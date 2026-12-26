"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
require("reflect-metadata");
const core_1 = require("@nestjs/core");
const app_module_1 = require("./app.module");
// Tiny in-memory rate limit for sign-in/sign-up/code requests (per IP).
const hits = new Map();
const limiter = (req, res, next) => {
    const k = req.ip + req.path, now = Date.now(), h = hits.get(k);
    if (!h || now - h.t > 60000)
        hits.set(k, { n: 1, t: now });
    else if (++h.n > 20)
        return res.status(429).json({ message: 'Too many requests. Please wait a minute.' });
    if (hits.size > 5000)
        for (const [key, v] of hits)
            if (now - v.t > 60000)
                hits.delete(key);
    next();
};
(async () => {
    const app = await core_1.NestFactory.create(app_module_1.AppModule, { rawBody: true });
    app.set('trust proxy', 1); // behind Render's proxy
    app.use('/auth', limiter);
    // Allow the dev browser and the native app shells (iOS: capacitor://localhost, Android: https://localhost)
    app.enableCors({ origin: [...(process.env.FRONTEND_URL || '').split(',').filter(Boolean), 'http://localhost:8100', 'http://localhost:4200', 'http://localhost', 'https://localhost', 'capacitor://localhost'] });
    await app.listen(process.env.PORT || 3000);
})();
