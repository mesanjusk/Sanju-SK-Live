import {NextResponse} from 'next/server';
import {snapshotDb,readiness,verifyStoreAdmin} from '@/lib/sk-snapshot.mjs';
export const dynamic='force-dynamic';export const runtime='nodejs';
const reply=(data,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'no-store'}});
export async function GET(req){if(!await verifyStoreAdmin(req.headers.get('authorization')))return reply({error:'Administrator sign-in required'},401);try{return reply(await readiness(await snapshotDb()))}catch{return reply({error:'Database snapshot unavailable'},503)}}
