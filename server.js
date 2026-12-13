import app from './backend/app.js';
await app.listen({port:Number(process.env.PORT||3001),host:'0.0.0.0'});
