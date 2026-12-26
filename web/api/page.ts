import { page } from "../server/site.js";
export default { fetch: (request: Request) => page(request) };
