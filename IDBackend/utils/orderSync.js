import axios from 'axios';
import {createOrderSyncAdapter} from './orderSyncDelivery.js';

// Opt-in; no customer data is sent when the endpoint or secret is absent.
export const syncCommerceOrder=createOrderSyncAdapter({post:(...args)=>axios.post(...args)});
