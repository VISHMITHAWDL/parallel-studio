import app from '../backend/app.js';
export default async function handler(req,res){await app.ready();app.server.emit('request',req,res);}
