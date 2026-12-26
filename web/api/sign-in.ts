import { signIn } from "../server/site.js";
export default { fetch: (request: Request) => signIn(request) };
