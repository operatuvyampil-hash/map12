const { afterEach, test } = require("node:test");
const assert = require("node:assert/strict");
const handler = require("./site-control");

const originalFetch = global.fetch;
const originalEnv = {
    adminPassword: process.env.ADMIN_PASSWORD,
    kvUrl: process.env.KV_REST_API_URL,
    kvToken: process.env.KV_REST_API_TOKEN,
    upstashUrl: process.env.UPSTASH_REDIS_REST_URL,
    upstashToken: process.env.UPSTASH_REDIS_REST_TOKEN
};

function createResponse() {
    return {
        headers: {},
        statusCode: 200,
        body: null,
        setHeader(name, value) {
            this.headers[name] = value;
        },
        status(code) {
            this.statusCode = code;
            return this;
        },
        json(body) {
            this.body = body;
            return this;
        }
    };
}

async function call(method, body) {
    const response = createResponse();
    await handler({ method, body }, response);
    return response;
}

function configureStorage() {
    process.env.ADMIN_PASSWORD = "test-password";
    process.env.KV_REST_API_URL = "https://kv.example.test";
    process.env.KV_REST_API_TOKEN = "test-token";
    const values = new Map();
    global.fetch = async (_url, options) => {
        const [command, key, value] = JSON.parse(options.body);
        if (command === "GET") {
            return Response.json({ result: values.get(key) || null });
        }
        if (command === "SET") {
            values.set(key, value);
            return Response.json({ result: "OK" });
        }
        throw new Error("Unexpected storage command");
    };
}

afterEach(() => {
    global.fetch = originalFetch;
    for (const [name, value] of [
        ["ADMIN_PASSWORD", originalEnv.adminPassword],
        ["KV_REST_API_URL", originalEnv.kvUrl],
        ["KV_REST_API_TOKEN", originalEnv.kvToken],
        ["UPSTASH_REDIS_REST_URL", originalEnv.upstashUrl],
        ["UPSTASH_REDIS_REST_TOKEN", originalEnv.upstashToken]
    ]) {
        if (value === undefined) delete process.env[name];
        else process.env[name] = value;
    }
});

test("reports missing persistent storage instead of accepting an unsaved update", async () => {
    delete process.env.KV_REST_API_URL;
    delete process.env.KV_REST_API_TOKEN;
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;

    const response = await call("POST", { password: "test-password", closed: true });

    assert.equal(response.statusCode, 503);
    assert.match(response.body.error, /storage is not configured/i);
});

test("authenticates, persists site state, and returns it on later reads", async () => {
    configureStorage();

    const denied = await call("POST", { password: "wrong", closed: true });
    assert.equal(denied.statusCode, 401);

    const login = await call("POST", { action: "authenticate", password: "test-password" });
    assert.equal(login.statusCode, 200);
    assert.deepEqual(login.body, { closed: false, notice: "", closedText: "", markers: [] });

    const update = await call("POST", { password: "test-password", closed: true });
    assert.equal(update.statusCode, 200);
    assert.equal(update.body.closed, true);

    const read = await call("GET");
    assert.equal(read.statusCode, 200);
    assert.equal(read.body.closed, true);
});

test("rejects malformed or oversized updates", async () => {
    configureStorage();

    const malformed = await call("POST", "{");
    assert.equal(malformed.statusCode, 400);

    const oversized = await call("POST", {
        password: "test-password",
        notice: "x".repeat(161)
    });
    assert.equal(oversized.statusCode, 400);
});

test("adds, removes, and clears global map markers", async () => {
    configureStorage();

    const added = await call("POST", {
        password: "test-password",
        action: "addMarker",
        type: "explosion",
        lat: 50.45,
        lng: 30.52,
        name: "Київ"
    });
    assert.equal(added.statusCode, 200);
    assert.equal(added.body.markers.length, 1);
    assert.equal(added.body.markers[0].type, "explosion");
    assert.equal(added.body.markers[0].name, "Київ");

    const markerId = added.body.markers[0].id;
    const removed = await call("POST", {
        password: "test-password",
        action: "removeMarker",
        id: markerId
    });
    assert.equal(removed.statusCode, 200);
    assert.equal(removed.body.markers.length, 0);

    await call("POST", {
        password: "test-password",
        action: "addMarker",
        type: "downed",
        lat: 49.1,
        lng: 32.4
    });
    const cleared = await call("POST", {
        password: "test-password",
        action: "clearMarkers"
    });
    assert.equal(cleared.statusCode, 200);
    assert.equal(cleared.body.markers.length, 0);
});
