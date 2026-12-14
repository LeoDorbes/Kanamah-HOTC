import { createGameServer } from './server.ts';
const debug = process.argv.slice(2).includes('--dev')
  && process.env.NODE_ENV !== 'production'
  && process.env.KANAMAH_DEBUG === '1';
const debugStartMinute = debug ? Number(process.env.KANAMAH_DEBUG_START_MINUTE ?? 0) : 0;
const instance=await createGameServer(Number(process.env.PORT??2567), { debug, debugStartMinute });
console.log(`Heart of the City · serveur http://localhost:${instance.port}`);
if (debug) console.log('Mode debug local actif.');
let closing=false;
async function shutdown() { if(closing)return;closing=true;await instance.close(); }
process.on('SIGINT',shutdown);process.on('SIGTERM',shutdown);
