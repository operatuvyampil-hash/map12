const { timingSafeEqual } = require("node:crypto");

const STATE_KEY = "vartovamapradar:site-control";
const DEFAULT_STATE = {
    closed: false,
    notice: "",
    closedText: "",
    markers: []
};

function getStorageConfig() {
    const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
    const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
    return url && token ? { url, token } : null;
}

function passwordMatches(supplied, expected) {
    if (typeof supplied !== "string" || !expected) return false;
    const suppliedBuffer = Buffer.from(supplied);
    const expectedBuffer = Buffer.from(expected);
    return suppliedBuffer.length === expectedBuffer.length
        && timingSafeEqual(suppliedBuffer, expectedBuffer);
}

async function redisCommand(storage, ...command) {
    const response = await fetch(storage.url, {
        method: "POST",
        headers: {
            Authorization: `Bearer ${storage.token}`,
            "Content-Type": "application/json"
        },
        body: JSON.stringify(command)
    });
    const payload = await response.json();
    if (!response.ok || payload.error) throw new Error("Storage request failed");
    return payload.result;
}

async function readState(storage) {
    const stored = await redisCommand(storage, "GET", STATE_KEY);
    if (stored === null) return { ...DEFAULT_STATE };

    const state = typeof stored === "string" ? JSON.parse(stored) : stored;
    if (!state || typeof state.closed !== "boolean"
        || typeof state.notice !== "string" || typeof state.closedText !== "string"
        || (state.markers !== undefined && !Array.isArray(state.markers))) {
        throw new Error("Stored site-control state is invalid");
    }
    return {
        closed: state.closed,
        notice: state.notice.slice(0, 160),
        closedText: state.closedText.slice(0, 240),
        markers: Array.isArray(state.markers)
            ? state.markers.filter(marker =>
                marker && typeof marker.id === "string"
                && (marker.type === "explosion" || marker.type === "downed")
                && Number.isFinite(marker.lat) && Number.isFinite(marker.lng)
                && (marker.name === undefined || typeof marker.name === "string")
            ).slice(0, 100)
            : []
    };
}

function parseBody(body) {
    if (typeof body === "string") {
        try {
            return JSON.parse(body);
        } catch {
            return null;
        }
    }
    return body && typeof body === "object" && !Array.isArray(body) ? body : null;
}

module.exports = async function handler(req, res) {
    res.setHeader("Cache-Control", "no-store, max-age=0");

    if (!["GET", "POST"].includes(req.method)) {
        res.setHeader("Allow", "GET, POST");
        return res.status(405).json({ error: "Method not allowed" });
    }

    const storage = getStorageConfig();
    if (!storage) {
        return res.status(503).json({ error: "Site-control storage is not configured" });
    }

    try {
        const state = await readState(storage);
        if (req.method === "GET") return res.status(200).json(state);

        const body = parseBody(req.body);
        if (!body) return res.status(400).json({ error: "Invalid JSON body" });
        if (!process.env.ADMIN_PASSWORD) {
            return res.status(503).json({ error: "Admin authentication is not configured" });
        }
        if (!passwordMatches(body.password, process.env.ADMIN_PASSWORD)) {
            return res.status(401).json({ error: "Invalid admin password" });
        }
        if (body.action === "authenticate") return res.status(200).json(state);

        const update = {};
        if (Object.hasOwn(body, "closed")) {
            if (typeof body.closed !== "boolean") {
                return res.status(400).json({ error: "The closed flag must be boolean" });
            }
            update.closed = body.closed;
        }
        if (Object.hasOwn(body, "notice")) {
            if (typeof body.notice !== "string" || body.notice.length > 160) {
                return res.status(400).json({ error: "Notice must be a string of at most 160 characters" });
            }
            update.notice = body.notice.trim();
        }
        if (Object.hasOwn(body, "closedText")) {
            if (typeof body.closedText !== "string" || body.closedText.length > 240) {
                return res.status(400).json({ error: "Closed-page text must be a string of at most 240 characters" });
            }
            update.closedText = body.closedText.trim();
        }
        if (body.action === "addMarker") {
            const markerType = body.type;
            const lat = Number(body.lat);
            const lng = Number(body.lng);
            if (!["explosion", "downed"].includes(markerType)
                || !Number.isFinite(lat) || !Number.isFinite(lng)
                || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
                return res.status(400).json({ error: "Invalid global marker" });
            }
            const markers = Array.isArray(state.markers) ? [...state.markers] : [];
            if (markers.length >= 100) markers.shift();
            markers.push({
                id: `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
                type: markerType,
                lat,
                lng,
                name: typeof body.name === "string" ? body.name.trim().slice(0, 120) : "",
                createdAt: new Date().toISOString()
            });
            update.markers = markers;
        } else if (body.action === "removeMarker") {
            if (typeof body.id !== "string") {
                return res.status(400).json({ error: "Marker id is required" });
            }
            update.markers = (state.markers || []).filter(marker => marker.id !== body.id);
        } else if (body.action === "clearMarkers") {
            update.markers = [];
        }
        if (Object.keys(update).length === 0) {
            return res.status(400).json({ error: "No supported site-control changes provided" });
        }

        const nextState = { ...state, ...update };
        await redisCommand(storage, "SET", STATE_KEY, JSON.stringify(nextState));
        return res.status(200).json(nextState);
    } catch (error) {
        console.error("Site-control API request failed");
        return res.status(503).json({ error: "Could not read or save site-control state" });
    }
};
