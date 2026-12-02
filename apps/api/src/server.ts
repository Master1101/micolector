import { buildApp } from "./app.ts";
import { migrate } from "./migrate.ts";

await migrate();
const app = await buildApp();
await app.listen({ port: Number(process.env.PORT ?? 3001), host: "0.0.0.0" });
