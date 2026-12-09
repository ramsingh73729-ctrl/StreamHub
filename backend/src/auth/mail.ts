import { Injectable, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { Queue, Worker } from 'bullmq';
import { createTransport, Transporter } from 'nodemailer';
import { parseConfig, type AppConfig } from '../config';
type MailJob={kind:'verify'|'reset';email:string;token:string};
export function createMailSender(config: AppConfig, send: typeof fetch = fetch) {
 if (config.MAIL_TRANSPORT === 'brevo') {
  const key = config.BREVO_API_KEY;
  if (!key) throw new Error('Brevo transport is not configured');
  return {
   async sendMail(to: string, subject: string, text: string): Promise<void> {
    const response = await send('https://api.brevo.com/v3/smtp/email', {
     method:'POST', redirect:'error', signal:AbortSignal.timeout(10_000),
     headers:{'api-key':key, 'content-type':'application/json', accept:'application/json'},
     body:JSON.stringify({sender:{email:config.SMTP_FROM,name:'StreamHub'},to:[{email:to}],subject,textContent:text}),
    });
    await response.body?.cancel();
    if (!response.ok) throw new Error(`Email provider returned status ${response.status}`);
   },
   close() {},
  };
 }
 if (config.MAIL_TRANSPORT === 'mailjet') {
  if (!config.MAILJET_API_KEY || !config.MAILJET_API_SECRET) throw new Error('Mailjet transport is not configured');
  const auth = Buffer.from(config.MAILJET_API_KEY + ':' + config.MAILJET_API_SECRET).toString('base64');
  return {
   async sendMail(to: string, subject: string, text: string): Promise<void> {
    const response = await send('https://api.mailjet.com/v3.1/send', {
     method:'POST', redirect:'error', signal:AbortSignal.timeout(10_000),
     headers:{authorization:'Basic '+auth, 'content-type':'application/json', accept:'application/json'},
     body:JSON.stringify({Messages:[{From:{Email:config.SMTP_FROM,Name:'StreamHub'},To:[{Email:to}],Subject:subject,TextPart:text}]}),
    });
    if (!response.ok) {
     await response.body?.cancel();
     throw new Error('Email provider returned status ' + response.status);
    }
    const payload = await response.json().catch(() => null) as {Messages?: Array<{Status?:string}>}|null;
    if (!Array.isArray(payload?.Messages) || payload.Messages.length !== 1 || payload.Messages[0]?.Status !== 'success') {
     throw new Error('Email provider did not accept the message');
    }
   },
   close() {},
  };
 }
 const smtp:Transporter = createTransport({host:config.SMTP_HOST,port:config.SMTP_PORT,secure:config.SMTP_SECURE,
  ...(config.SMTP_USER?{auth:{user:config.SMTP_USER,pass:config.SMTP_PASSWORD}}:{})});
 return {
  async sendMail(to:string,subject:string,text:string):Promise<void>{await smtp.sendMail({from:config.SMTP_FROM,to,subject,text});},
  close(){smtp.close();},
 };
}
@Injectable()
export class EmailQueue implements OnModuleInit, OnModuleDestroy {
 private queue?:Queue<MailJob>;
 private worker?:Worker<MailJob>;
 private transporter?:ReturnType<typeof createMailSender>;
 async onModuleInit():Promise<void>{const c=parseConfig(process.env);const u=new URL(c.REDIS_URL);const connection={host:u.hostname,port:Number(u.port||6379),username:u.username?decodeURIComponent(u.username):undefined,password:u.password?decodeURIComponent(u.password):undefined,db:u.pathname.length>1?Number(u.pathname.slice(1)):0,...(u.protocol==='rediss:'?{tls:{}}:{})};this.queue=new Queue<MailJob>('streamhub-email',{connection});this.transporter=createMailSender(c);this.worker=new Worker<MailJob>('streamhub-email',async job=>{const link=new URL(job.data.kind==='verify'?'/verify-email':'/reset-password',c.APP_ORIGIN);link.hash=new URLSearchParams({token:job.data.token}).toString();await this.transporter!.sendMail(job.data.email,job.data.kind==='verify'?'Verify your StreamHub email':'Reset your StreamHub password',`Open this link to continue: ${link.href}`)},{connection,concurrency:2});this.worker.on('error',()=>{});}
 async send(kind:MailJob['kind'],email:string,token:string):Promise<void>{if(!this.queue)throw new Error('Email queue unavailable');await this.queue.add(kind,{kind,email,token},{attempts:3,backoff:{type:'exponential',delay:5000},removeOnComplete:true,removeOnFail:{age:3600,count:1000}})}
 async onModuleDestroy():Promise<void>{await this.worker?.close();await this.queue?.close();this.transporter?.close()}
}
