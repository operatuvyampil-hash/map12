const UPSTREAM_URL = "https://alerts.com.ua/api/states";

module.exports = async function handler(req, res) {
    res.setHeader("Cache-Control", "no-store, max-age=0");
    res.setHeader("Access-Control-Allow-Origin", "*");

    if (req.method !== "GET") {
        res.setHeader("Allow", "GET");
        return res.status(405).json({ error: "Method not allowed" });
    }

    try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 12000);
        const response = await fetch(UPSTREAM_URL, {
            cache: "no-store",
            signal: controller.signal,
            headers: { Accept: "application/json", "User-Agent": "Flamingo-Map/1.0" }
        });
        clearTimeout(timer);

        if (!response.ok) throw new Error("Upstream returned HTTP " + response.status);
        const payload = await response.json();
        return res.status(200).json(payload);
    } catch (error) {
        console.error("Air alerts proxy failed:", error && error.message ? error.message : error);
        return res.status(502).json({ error: "Air alerts source unavailable" });
    }
};
