// Dev-server proxy: `ng serve` forwards /api to the backend gateway, so the browser only ever
// talks to its own origin (no CORS, and cookies just work).
//
// A .mjs file rather than proxy.conf.json because the gateway's address isn't fixed: when the
// Aspire AppHost starts the app it passes it in `services__gateway__*` (from .WithReference(gateway)).
// Running `ng serve` alone, set GATEWAY_URL or use the default below.
const target =
  process.env.GATEWAY_URL ||
  process.env.services__gateway__https__0 ||
  process.env.services__gateway__http__0 ||
  'http://localhost:5080';

export default {
  '/api': {
    target,
    // The gateway sees its own host, which matters for its host-based checks and cookies.
    changeOrigin: true,
    // Aspire's development certificate is self-signed.
    secure: false,
  },
};
