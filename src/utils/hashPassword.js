// Passwords are stored as SHA-256 hashes, never as plain text.
// Note: this is a browser-only demo. A real product must verify passwords on a server.
export async function hashPassword(password) {
    const data = new TextEncoder().encode(`team-portal:${password}`);
    const hashBuffer = await crypto.subtle.digest("SHA-256", data);
    const hex = Array.from(new Uint8Array(hashBuffer), (b) => b.toString(16).padStart(2, "0")).join("");
    return `sha256:${hex}`;
}
