// Browsers only offer crypto.randomUUID on https or localhost. The Azure copy is reached over plain http, so provide it.
if (typeof crypto !== "undefined" && !crypto.randomUUID) {
  crypto.randomUUID = () => "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) => (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16));
}
