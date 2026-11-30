import test from 'node:test';
import assert from 'node:assert/strict';
import {whatsappLink} from '../lib/whatsapp.mjs';
test('WA link normalizes India phone and encodes centre and private link',()=>{const link='https://sk-calendar.onrender.com/c/example-token';const parsed=new URL(whatsappLink('+91 98765 43210','ABC & Centre',link));assert.equal(parsed.origin,'https://wa.me');assert.equal(parsed.pathname,'/919876543210');assert.ok(parsed.searchParams.get('text').includes('ABC & Centre'));assert.ok(parsed.searchParams.get('text').includes(link));});
test('WA link adds India country code to a ten digit phone',()=>assert.equal(new URL(whatsappLink('9876543210','Centre','https://example.com')).pathname,'/919876543210'));
test('invalid recipient is rejected',()=>assert.throws(()=>whatsappLink('123','Centre','https://example.com')));
