import { createServer } from "node:http";
import { analyticsListener } from "../server/analytics/http.js";
const port=Number(process.env.ANALYTICS_PORT||8788);
createServer((req,res)=>analyticsListener(req,res))
 .listen(port,"127.0.0.1",()=>console.log(`Analytics table: http://localhost:${port}/analytics\nAnalytics JSON: http://localhost:${port}/api/builder-users`));
