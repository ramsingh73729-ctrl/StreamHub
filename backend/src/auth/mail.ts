import { Injectable, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { Queue, Worker } from 'bullmq';
import { createTransport, Transporter } from 'nodemailer';
import { parseConfig } from '../config';
type MailJob={kind:'verify'|'reset';email:string;token:string};
@Injectable()
export class EmailQueue implements OnModuleInit, OnModuleDestroy {
 private queue?:Queue<MailJob>;
 private worker?:Worker<MailJob>;
 private transporter?:Transporter;
 async onModuleInit():Promise<void>{const c=parseConfig(process.env);const u=new URL(c.REDIS_URL);const connection={host:u.hostname,port:Number(u.port||6379),username:u.username?decodeURIComponent(u.username):undefined,password:u.password?decodeURIComponent(u.password):undefined,db:u.pathname.length>1?Number(u.pathname.slice(1)):0,...(u.protocol==='rediss:'?{tls:{}}:{})};this.queue=new Queue<MailJob>('streamhub-email',{connection});this.transporter=createTransport({host:c.SMTP_HOST,port:c.SMTP_PORT,secure:c.SMTP_SECURE,...(c.SMTP_USER?{auth:{user:c.SMTP_USER,pass:c.SMTP_PASSWORD}}:{})});this.worker=new Worker<MailJob>('streamhub-email',async job=>{const link=new URL(job.data.kind==='verify'?'/verify-email':'/reset-password',c.APP_ORIGIN);link.hash=new URLSearchParams({token:job.data.token}).toString();await this.transporter!.sendMail({from:c.SMTP_FROM,to:job.data.email,subject:job.data.kind==='verify'?'Verify your StreamHub email':'Reset your StreamHub password',text:`Open this link to continue: ${link.href}`})},{connection,concurrency:2});this.worker.on('error',()=>{});}
 async send(kind:MailJob['kind'],email:string,token:string):Promise<void>{if(!this.queue)throw new Error('Email queue unavailable');await this.queue.add(kind,{kind,email,token},{attempts:3,backoff:{type:'exponential',delay:5000},removeOnComplete:true,removeOnFail:{age:3600,count:1000}})}
 async onModuleDestroy():Promise<void>{await this.worker?.close();await this.queue?.close();this.transporter?.close()}
}
