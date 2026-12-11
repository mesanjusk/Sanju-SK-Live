'use client';
import dynamic from 'next/dynamic';
const Shop=dynamic(()=>import('../../shop/Root'),{ssr:false,loading:()=>null});
export default function StorefrontClient(){return <Shop/>}