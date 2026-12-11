import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import {websiteDatabaseName} from '../utils/websiteDatabaseGuard.js';

const {MongoClient}=mongoose.mongo;

test('accepts only explicitly named website databases',()=>{
  assert.equal(websiteDatabaseName('mongodb://localhost:27017/sanjusk',MongoClient),'sanjusk');
  assert.equal(websiteDatabaseName('mongodb+srv://u:p@cluster0.abc.mongodb.net/sanjusk_fresh?w=majority',MongoClient),'sanjusk_fresh');
});

test('refuses MIS or unnamed databases',()=>{
  for(const uri of ['mongodb://localhost:27017/MISSK','mongodb://localhost:27017','mongodb://localhost:27017/test',''])
    assert.throws(()=>websiteDatabaseName(uri,MongoClient),/website database|Refusing/);
});
