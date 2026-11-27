/** Approved protected-preview surfaces. Engine role and ownership rules still apply. */
export function previewEngineRouteAllowed(method: string, path: string[]): boolean {
  if (path.some(part => !part || part === "." || part === ".." || /[/%\\]/.test(part))) return false;
  const [area, action, detail] = path;
  const exact = path.join("/");
  if (method === "GET") {
    return exact === "health" || exact === "auth/whoami" ||
      area === "events" && (path.length <= 2 || path.length === 3 && detail === "seats") ||
      (area === "favorites" || area === "alerts") && path.length === 1 ||
      (area === "catalog" || area === "submissions") && Boolean(action);
  }
  if (method === "POST") {
    return ["auth/register", "auth/login", "auth/logout", "pricing/preview", "promos/validate"].includes(exact) ||
      (area === "favorites" || area === "alerts") && path.length === 1 ||
      area === "catalog" && Boolean(action) ||
      area === "submissions";
  }
  if (method === "DELETE" && (area === "favorites" || area === "alerts")) return path.length === 2;
  return (method === "PATCH" || method === "DELETE") && area === "submissions" && Boolean(action);
}
