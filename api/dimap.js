const DIMAP_API_URL = "https://radar.povitryanavarta.pp.ua/api/dimap";
const UPSTREAM_TIMEOUT_MS = 10000;

module.exports = async function handler(req, res) {
    res.setHeader("Cache-Control", "no-store, max-age=0");

    if (req.method !== "GET") {
        res.setHeader("Allow", "GET");
        return res.status(405).json({ ok: false, error: "Method not allowed" });
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);

    try {
        const upstream = await fetch(DIMAP_API_URL, {
            cache: "no-store",
            signal: controller.signal
        });
        if (!upstream.ok) {
            throw new Error("Dimap upstream returned HTTP " + upstream.status);
        }

        const data = await upstream.json();
        if (!data || data.ok !== true || !Array.isArray(data.targets)) {
            throw new Error("Dimap upstream returned an invalid payload");
        }

        return res.status(200).json(data);
    } catch (error) {
        console.error("Dimap proxy failed:", error);
        return res.status(502).json({ ok: false, error: "Dimap source is unavailable" });
    } finally {
        clearTimeout(timeout);
    }
};
