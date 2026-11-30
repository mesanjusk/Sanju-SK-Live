'use client';
import dynamic from 'next/dynamic';
const Shop=dynamic(()=>import('../../shop/Root'),{ssr:false,loading:()=> <main style={{padding:30}}>Loading SK Digital designs…</main>});
export default function StorefrontClient(){return <Shop/>}