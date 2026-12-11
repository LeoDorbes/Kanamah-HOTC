import { createGameServer } from './server.ts';
const instance=await createGameServer(Number(process.env.PORT??2567));
console.log(`Heart of the City · serveur http://localhost:${instance.port}`);
let closing=false;
async function shutdown() { if(closing)return;closing=true;await instance.close(); }
process.on('SIGINT',shutdown);process.on('SIGTERM',shutdown);
