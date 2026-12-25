import {cpSync,existsSync,mkdirSync,readFileSync,readdirSync,renameSync,rmSync,statSync,writeFileSync} from 'node:fs';
import {join,resolve,relative} from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildMode} from '../unified/runtime-mode.mjs';
import {SERVICE_SLUGS,CATEGORY_REDIRECTS} from '../IDBackend/platform/storefront/servicePages.js';
const mode=buildMode(process.env);
const root=fileURLToPath(new URL('../',import.meta.url)),out=join(root,'.unified-build');
const read=p=>readFileSync(p,'utf8'),write=(p,v)=>{mkdirSync(resolve(p,'..'),{recursive:true});writeFileSync(p,v)};
const json=p=>JSON.parse(read(p));
const files=dir=>readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?files(join(dir,e.name)):[join(dir,e.name)]);
const modify=(dir,fn)=>{for(const p of files(dir))if(/\.(?:js|jsx|mjs|ts|tsx|css)$/.test(p)&&!/\.(?:test|spec)\./.test(p))write(p,fn(read(p),p));};
if(!existsSync(join(root,'IDFrontend/dist')))throw Error('Build storefront CSS first: npm ci --prefix IDFrontend && npm run build --prefix IDFrontend');
rmSync(out,{recursive:true,force:true});mkdirSync(out,{recursive:true});
const inv=join(root,'modules/einvite'),cal=join(root,'modules/calendar'),shop=join(root,'IDFrontend');
for(const p of ['src','public','prisma','tsconfig.json','next.config.ts','postcss.config.mjs','eslint.config.mjs'])if(existsSync(join(inv,p)))cpSync(join(inv,p),join(out,p),{recursive:true,filter:file=>!/\.test\.tsx?$/.test(file)}); // tests are checked in their own module
const invApp=join(out,'src/app'),tempApp=join(out,'src/einvite-app-original');
renameSync(invApp,tempApp);mkdirSync(invApp);renameSync(tempApp,join(invApp,'(invitations)'));
const zone=join(invApp,'(invitations)');
const invLayout=join(zone,'layout.tsx');
let layout=read(invLayout);
layout=layout.replace(/import\s*\{[\s\S]*?\}\s*from "next\/font\/google";/,'');
// Restore the type-only metadata import if the broad multiline expression removed it.
if(!layout.includes('import type { Metadata, Viewport } from "next";'))layout='import type { Metadata, Viewport } from "next";\n'+layout;
layout=layout.replace(/const inter = Inter\([\s\S]*?export const metadata:/,'export const metadata:');
layout=layout.replace(/className=\{\x60\$\{inter.variable\}[\s\S]*?font-sans antialiased\x60\}/,'className="sk-invite-local-fonts font-sans antialiased"');
const fontImports=['@fontsource/inter/400.css','@fontsource/inter/600.css','@fontsource/playfair-display/500.css','@fontsource/playfair-display/600.css','@fontsource/playfair-display/700.css','@fontsource/great-vibes/400.css','@fontsource/cormorant-garamond/400.css','@fontsource/cormorant-garamond/600.css','@fontsource/cormorant-garamond/400-italic.css','@fontsource/eb-garamond/400.css','@fontsource/eb-garamond/500.css'].map(p=>'import "'+p+'";').join('\n');
write(invLayout,fontImports+'\n'+layout);
const css=join(zone,'globals.css');write(css,read(css)+'\n.sk-invite-local-fonts { --font-inter: "Inter"; --font-playfair: "Playfair Display"; --font-great-vibes: "Great Vibes"; --font-cormorant: "Cormorant Garamond"; --font-eb-garamond: "EB Garamond"; }\n');

renameSync(join(zone,'admin'),join(zone,'invitation-admin'));
renameSync(join(zone,'contact'),join(zone,'invitation-contact'));
mkdirSync(join(zone,'invitations'));renameSync(join(zone,'page.tsx'),join(zone,'invitations/page.tsx'));
const invitationLanding=join(zone,'invitations/page.tsx');
write(invitationLanding,read(invitationLanding)
 .replace('const TITLE =','export const dynamic = "force-dynamic";\n\nconst TITLE =')
 .replace('  const [catalog, demos] = await Promise.all(', `  if (process.env.NEXT_PUBLIC_SK_FRESH_START === "1" && !process.env.MONGODB_URI) {
    return <main className="mx-auto max-w-3xl space-y-4 px-6 py-10">
      <a href="/">← SK Digital catalogue</a>
      <h1 className="text-3xl font-semibold">Digital invitations</h1>
      <p>Invitation designs will appear here when published.</p>
    </main>;
  }
  const [catalog, demos] = await Promise.all(`)
 .replace('canonical: "/"','canonical: "https://www.sanjusk.in/invitations"')
 .replace('url: "/",','url: "https://www.sanjusk.in/invitations",'));
for(const p of ['robots.ts','sitemap.ts'])rmSync(join(zone,p),{force:true});
// Rewrite invitation-specific admin paths, not the existing store API.
modify(join(out,'src'),(s,p)=>p.includes('/wedding-pdf-admin/')?s:s.replace(/(["'`])\/admin(?=[/?#"'`$])/g,'$1/invitation-admin')
 .replace(/(["'`])\/contact(?=[/?#"'`$])/g,'$1/invitation-contact')
 .replace(/"\/admin\/:path\*"/g,'"/invitation-admin/:path*"')
 .replace(/callbackUrl=\/admin\b/g,'callbackUrl=/invitation-admin')
 .replace(/@\/app\/admin(?=\/|["'])/g,'@/app/(invitations)/invitation-admin')
 .replace(/@\/app\/(?!\(invitations\)\/)/g,'@/app/(invitations)/'));
const unifiedHealth=join(zone,'api/health/route.ts');
write(unifiedHealth,read(unifiedHealth)
 .replace('"sk-digital-invites"', '"sanjusk-unified"')
 .replace('      ok: true,', '      ok: true,\n      mode: process.env.SK_STORE_RUNTIME || "preview",\n      ...(process.env.NEXT_PUBLIC_SK_FRESH_START === "1" ? { databaseConfigured: Boolean(process.env.MONGODB_URI) } : {}),'));
const calendarZone=join(invApp,'(calendar)');
cpSync(join(cal,'app'),join(calendarZone,'calendar'),{recursive:true});cpSync(join(cal,'lib'),join(calendarZone,'lib'),{recursive:true});
cpSync(join(cal,'public'),join(out,'public/calendar-assets'),{recursive:true});
rmSync(join(calendarZone,'calendar/page.js'));
const oldLayout=join(calendarZone,'calendar/layout.js');
write(join(calendarZone,'layout.js'),read(oldLayout).replace("'./style.css'","'./calendar/style.css'"));rmSync(oldLayout);
const calendarSession = join(calendarZone,'lib/shared-admin.mjs');
modify(calendarZone,(s,p)=>p===calendarSession?s:s.replace(/(["'`])\/api\//g,'$1/calendar/api/').replace(/(["'`])\/admin(?=[/?#"'`$])/g,'$1/calendar/admin').replace(/(["'`])\/c\//g,'$1/calendar/c/').replace(/(["'`])\/(mkcl\.svg|calendar-art\.svg|sample-centers\.csv)/g,'$1/calendar-assets/$2'));
write(calendarSession,read(calendarSession).replace("const accountOrigin='https://sanju-sk-live.onrender.com';",
 "const accountOrigin=['embedded','fresh'].includes(process.env.SK_STORE_RUNTIME) ? 'http://127.0.0.1:'+process.env.SK_EMBEDDED_PORT+'/_sk-store' : 'https://sanju-sk-live.onrender.com';"));
// Use the existing React storefront, not an iframe. CSS is compiled using its existing Tailwind pipeline; Next compiles the component tree.
const shopDir=join(out,'src/shop');cpSync(join(shop,'src'),shopDir,{recursive:true});
modify(shopDir,(s,p)=>s.replace(/^\s*import\s+['"][^'"]*\.css['"];?\s*$/gm,'')
 .replace(/import\.meta\.env\.DEV\b/g,"(process.env.NODE_ENV!=='production')")
 .replace(/import\.meta\.env\.PROD\b/g,"(process.env.NODE_ENV==='production')")
 .replace(/import\.meta\.env\.VITE_([A-Z0-9_]+)/g,'process.env.NEXT_PUBLIC_$1')
 .replace(/import\.meta\.env\[key\]/g,'process.env[key]'));
write(join(shopDir,'config/env.js'),'export const validateEnv=()=>{};\n');
const apiPath=join(shopDir,'api.js');
write(apiPath,read(apiPath).replace("axios.defaults.baseURL =\n  ", "axios.defaults.baseURL = process.env.NEXT_PUBLIC_SK_STORE_EMBEDDED === '1' ? '/_sk-store' :\n  ").replace('axios.interceptors.request.use((config) => {', "axios.interceptors.request.use((config) => {\n  if(process.env.NEXT_PUBLIC_SK_PREVIEW==='1'&&!['get','head'].includes(String(config.method||'get').toLowerCase())&&!(String(config.method).toLowerCase()==='post'&&config.url==='/api/users/login')) return Promise.reject(new Error('Staging is read-only. Use the live site to place orders.'));\n"));
const adminPath=join(shopDir,'components/AdminDashboard.jsx');
let admin=read(adminPath);admin="import UnifiedStatus from './UnifiedStatus';\n"+admin;
admin=admin.replace("{ key: 'calendar',", "{ key: 'unified', label: 'Unified workspace', Icon: Inventory2Icon, permission: 'canManageUsers' },\n  { key: 'calendar',").replace("case 'calendar':", "case 'unified': return <UnifiedStatus/>;\n      case 'calendar':").replace("'orders','calendar','wedding-pdfs','einvite'].includes", "'orders','calendar','wedding-pdfs','einvite','unified'].includes").replace("item.key!=='calendar'||userRole==='admin'", "!['calendar','unified'].includes(item.key)||userRole==='admin'");
write(adminPath,admin);
const shopZone=join(invApp,'(shop)');mkdirSync(shopZone,{recursive:true});
const dist=join(shop,'dist'),assetDir=join(dist,'assets');
const styles=files(assetDir).filter(p=>p.endsWith('.css')).sort();
const entry=read(join(dist,'index.html')),first=[...entry.matchAll(/href="\/assets\/([^"]+\.css)"/g)].map(m=>join(assetDir,m[1]));
write(join(shopZone,'shop.css'),[...new Set([...first,...styles])].map(read).join('\n'));
for(const p of files(assetDir))if(!/\.(?:js|css|map)$/.test(p)){const dst=join(out,'public/assets',relative(assetDir,p));mkdirSync(resolve(dst,'..'),{recursive:true});cpSync(p,dst);}
for(const p of files(join(shop,'public'))){const at=relative(join(shop,'public'),p);if(at==='robots.txt'||at.startsWith('sitemap')||SERVICE_SLUGS.includes(at.split('/')[0])||at.startsWith('categories/'))continue;const dst=join(out,'public',relative(join(shop,'public'),p));if(!existsSync(dst)){mkdirSync(resolve(dst,'..'),{recursive:true});cpSync(p,dst);}}
const source=join(root,'unified');
for(const [src,dst] of [['catalogue-cards.mjs','src/lib/sk-catalogue-cards.mjs'],['native-gallery-client.mjs','src/lib/sk-native-gallery-client.mjs'],['snapshot.mjs','src/lib/sk-snapshot.mjs'],['catalogue-route.js','src/app/api/sk-unified/catalogue/route.js'],['admin-route.js','src/app/api/sk-unified/admin-status/route.js'],['admin-panel.jsx','src/shop/components/UnifiedStatus.jsx']])write(join(out,dst),read(join(source,src)));
for(const [src,dst] of [['shop-layout.jsx','(shop)/layout.jsx'],['shop-page.jsx','(shop)/[...path]/page.jsx'],['shop-not-found.jsx','(shop)/[...path]/not-found.jsx'],['spa-routes.mjs','(shop)/spa-routes.mjs'],['storefront-client.jsx','(shop)/storefront-client.jsx'],['shop-root.jsx','../shop/Root.jsx'],['calendar-entry.jsx','(shop)/calendar/preview-editor.jsx'],['calendar-page.jsx','(shop)/calendar/page.js'],['public-calendar-editor.jsx','(shop)/calendar/public-editor.jsx'],['invitation-design.jsx','(shop)/invitations/design/[id]/page.jsx'],['robots.js','robots.js']])write(join(invApp,dst),read(join(source,src)));
// The public shop front: server-rendered pages with their own small layout and stylesheet.
const storeZone=join(invApp,'(store)');
for(const [src,dst] of [['layout.jsx','layout.jsx'],['home.jsx','page.jsx'],['not-found.jsx','not-found.jsx'],['catalogue.jsx','catalogue/page.jsx'],['product.jsx','catalogue/[id]/page.jsx'],['category.jsx','shop/[category]/page.jsx'],['area.jsx','areas/[slug]/page.jsx'],['packages.jsx','wedding-packages/page.jsx'],['shortlist.jsx','shortlist/page.jsx'],['shared-shortlist.jsx','shared-shortlist/page.jsx'],['order-status.jsx','order-status/page.jsx'],['compare.jsx','compare/page.jsx'],['cart.jsx','cart/page.jsx'],['contact.jsx','contact/page.jsx'],['order-information.jsx','order-information/page.jsx'],['data.mjs','_store/data.mjs'],['JsonLd.jsx','_store/JsonLd.jsx'],['service.jsx','_store/service.jsx']])write(join(storeZone,dst),read(join(source,'store',src)));
cpSync(join(shop,'src/storefront/storefront.css'),join(storeZone,'storefront.css'));
for(const slug of SERVICE_SLUGS)write(join(storeZone,slug,'page.jsx'),`import { servicePage } from '../_store/service';\nexport const dynamic = 'force-dynamic';\nconst page = servicePage(${JSON.stringify(slug)});\nexport const generateMetadata = page.generateMetadata;\nexport default page.default;\n`);
write(join(out,'src/lib/sk-product-seo.mjs'),read(join(root,'IDBackend/utils/productSeo.js')));
write(join(out,'src/lib/sk-mis-product-seo.mjs'),read(join(root,'IDBackend/utils/misProductSeo.mjs')));
write(join(out,'start.mjs'),read(join(source,'start.mjs')));
write(join(out,'production-health.mjs'),read(join(source,'production-health.mjs')));
write(join(out,'empty-store.mjs'),read(join(source,'empty-store.mjs')));
write(join(out,'store-routing.mjs'),read(join(source,'store-routing.mjs')));
write(join(out,'shared-database.mjs'),read(join(source,'shared-database.mjs')));
write(join(out,'runtime-mode.mjs'),read(join(source,'runtime-mode.mjs')));
write(join(invApp,'sk-runtime-mode.mjs'),read(join(source,'runtime-mode.mjs')));
write(join(out,'sk-build.json'),JSON.stringify({mode})+'\n');
const ip=json(join(inv,'package.json')),sp=json(join(shop,'package.json')),cp=json(join(cal,'package.json'));
const deps={...sp.dependencies,...cp.dependencies,...ip.dependencies,...Object.fromEntries(['inter','playfair-display','great-vibes','cormorant-garamond','eb-garamond'].map(n=>['@fontsource/'+n,'^5.0.0']))};
const scripts = {
  build: 'prisma generate && next build',
  start: 'node start.mjs',
};
if (mode !== 'preview') {
  scripts.prebuild = 'npm ci --prefix ../IDBackend --omit=dev --no-audit --no-fund';
}
const pkg={name:'sanjusk-unified-web',version:'1.0.0',private:true,engines:{node:'>=22'},scripts,dependencies:deps,devDependencies:ip.devDependencies,
  // Security pins must reach the deployed app too, not only the modules' own installs.
  overrides:{...sp.overrides,...cp.overrides,...ip.overrides}};
write(join(out,'package.json'),JSON.stringify(pkg,null,2)+'\n');
cpSync(join(inv,'package-lock.json'),join(out,'package-lock.json'));
// Pin the shared framework to the already tested Einvite versions. Calendar and storefront are separately tested in CI.
const lock=json(join(out,'package-lock.json'));
for(const name of ['next','react','react-dom'])if(lock.packages?.['node_modules/'+name]?.version)pkg.dependencies[name]=lock.packages['node_modules/'+name].version;
write(join(out,'package.json'),JSON.stringify(pkg,null,2)+'\n');
// Keep copied invitation Prisma model names but namespace physical collections. Never run db push as a build step.
const schema=join(out,'prisma/schema.prisma');
// With SK_COLLECTION_PREFIX=web_ (sharing the MIS database) they become web_einvite_*.
const collectionPrefix=String(process.env.SK_COLLECTION_PREFIX??'').trim();
if(collectionPrefix!==''&&collectionPrefix!=='web_')throw new Error('SK_COLLECTION_PREFIX must be empty or web_');
write(schema,read(schema).replace(/@@map\("([^"]+)"\)/g,'@@map("'+collectionPrefix+'einvite_$1")'));
const config=join(out,'next.config.ts');
const preview=mode==='preview';
const options=`poweredByHeader: false,
  serverExternalPackages: ["exceljs"],
  env: {
    NEXT_PUBLIC_SK_NEXT: "1",
    NEXT_PUBLIC_SK_PREVIEW: "${preview ? '1' : '0'}",
    NEXT_PUBLIC_SK_STORE_EMBEDDED: "${preview ? '0' : '1'}",
    NEXT_PUBLIC_SK_FRESH_START: "${mode === 'fresh' ? '1' : '0'}",
  },
  async rewrites() {
    return [{ source: "/c/:token", destination: "/calendar/c/:token" }];
  },
  async redirects() {
    return storeRedirects;
  },
  async headers() {
    const noIndex = { key: "X-Robots-Tag", value: "noindex, nofollow" };
    return [
      { source: "/:path*", headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "no-referrer" },
        { key: "X-Frame-Options", value: "DENY" },
        ${preview ? 'noIndex,' : ''}
      ] },
      ...${preview ? '[]' : '["/wedding-pdf-admin/:path*", "/calendar/admin/:path*", "/calendar/artwork-review", "/invitation-admin/:path*", "/einvite-studio/:path*", "/sign-in"]'}.map(source => ({
        source, headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
        ],
      })),
      { source: "/fonts/:file*", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
      { source: "/images/:file*", headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }] },
      ...privatePaths.map(path => ({
        source: path.replace(/\\/$/, "") + "/:path*",
        headers: [noIndex, { key: "Cache-Control", value: "private, no-store" }],
      })),
    ];
  },`;
// Old public addresses keep working. Unknown /categories/ addresses go to the full shop.
const permanent=(source,destination)=>({source,destination,permanent:true});
const storeRedirects=[
 ...Object.entries(CATEGORY_REDIRECTS).map(([slug,to])=>permanent('/categories/'+slug,to)),
 permanent('/categories/:slug*','/catalogue'),permanent('/shop','/catalogue'),permanent('/home1','/'),permanent('/index.html','/'),permanent('/product','/products'),
 ...SERVICE_SLUGS.map(slug=>permanent('/'+slug+'/index.html','/'+slug)),
 {source:'/favorites',destination:'/shortlist',permanent:false},
];
write(config,'import { privatePaths } from "./runtime-mode.mjs";\nconst storeRedirects = '+JSON.stringify(storeRedirects)+';\n'+read(config).replace('output: "standalone",',options));
console.log('Assembled one Next.js application at .unified-build ('+mode+')');
