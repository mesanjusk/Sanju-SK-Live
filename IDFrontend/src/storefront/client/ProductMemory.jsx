'use client';
import { useEffect } from 'react';
import { seeProduct } from './store.js';
export default function ProductMemory({ id }) { useEffect(() => { seeProduct(id); }, [id]); return null; }
