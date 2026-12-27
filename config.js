// Local runs use the API served by the same Node process.
window.VAULT_API = location.hostname === "mohamadaliclay2000-arch.github.io"
  ? "https://legacy-vault-phase2.onrender.com"
  : "";
