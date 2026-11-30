import {NextResponse} from 'next/server';
import {snapshotDb,publicCatalogue} from '@/lib/sk-snapshot.mjs';
export const dynamic='force-dynamic';export const runtime='nodejs';
export async function GET(){try{return NextResponse.json(await publicCatalogue(await snapshotDb()),{headers:{'Cache-Control':'no-store'}})}catch{return NextResponse.json({error:'Catalogue snapshot unavailable'},{status:503,headers:{'Cache-Control':'no-store'}})}}
