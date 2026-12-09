import { NextResponse } from 'next/server';
import { snapshotDb, publicCatalogue, publicGallery, publicNativeProductPage, publicPrintDesignManifest } from '@/lib/sk-snapshot.mjs';
import { nativeProductPage, parseNativeProductQuery } from '@/lib/sk-catalogue-cards.mjs';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(request) {
  const headers = { 'Cache-Control': 'no-store' };
  const params = request.nextUrl.searchParams;
  if(params.get('view') === 'design-manifest'){
    const id=params.get('id');
    if(params.get('source')!=='print'||typeof id!=='string'||!/^[a-f0-9]{24}$/i.test(id)){
      return NextResponse.json({error:'Invalid design reference.'},{status:400,headers});
    }
    if(process.env.NEXT_PUBLIC_SK_FRESH_START === '1' && !process.env.SK_FRESH_DATABASE_URI){
      return NextResponse.json({manifest:null},{headers});
    }
    try{
      return NextResponse.json({manifest:await publicPrintDesignManifest(await snapshotDb(),id)},{headers});
    }catch{
      return NextResponse.json({error:'Design reference temporarily unavailable.'},{status:503,headers});
    }
  }
  if(params.get('view') === 'gallery'){
    if(process.env.NEXT_PUBLIC_SK_FRESH_START === '1' && !process.env.SK_FRESH_DATABASE_URI) {
      return NextResponse.json({version:1,galleryCards:[]},{headers});
    }
    try {
      return NextResponse.json(await publicGallery(await snapshotDb()),{headers});
    } catch {
      return NextResponse.json({error:'Studio catalogue temporarily unavailable.'},{status:503,headers});
    }
  }
  const discovery = params.get('view') === 'native-products';
  if(discovery){
    const query=parseNativeProductQuery(params);
    if(!query)return NextResponse.json({error:'Invalid studio, search or page.'}, {status:400,headers});
    if (process.env.NEXT_PUBLIC_SK_FRESH_START === '1' && !process.env.SK_FRESH_DATABASE_URI) {
      return NextResponse.json(nativeProductPage({},query),{headers});
    }
    try{
      return NextResponse.json(await publicNativeProductPage(await snapshotDb(),query),{headers});
    }catch{
      return NextResponse.json({error:'Studio products temporarily unavailable.'},{status:503,headers});
    }
  }
  if (process.env.NEXT_PUBLIC_SK_FRESH_START === '1' && !process.env.SK_FRESH_DATABASE_URI) {
    return NextResponse.json({ themes: [], calendars: [] }, { headers });
  }
  try {
    return NextResponse.json(await publicCatalogue(await snapshotDb()), { headers });
  } catch {
    return NextResponse.json({ error: 'Catalogue snapshot unavailable' }, { status: 503, headers });
  }
}
