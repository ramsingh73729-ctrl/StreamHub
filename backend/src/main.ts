import 'dotenv/config';
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Injectable, NestInterceptor, ExecutionContext, CallHandler, VersioningType } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import pino from 'pino';
import pinoHttp from 'pino-http';
import { Observable, map } from 'rxjs';
import { AppModule } from './app';
import { parseConfig } from './config';
@Catch()
export class ErrorFilter implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost): void {
    const response=host.switchToHttp().getResponse<Response>();
    const status=error instanceof HttpException?error.getStatus():HttpStatus.INTERNAL_SERVER_ERROR;
    response.status(status).json({error:{code:status===503?'SERVICE_UNAVAILABLE':status===404?'NOT_FOUND':status>=500?'INTERNAL_ERROR':'REQUEST_ERROR',message:status>=500&&status!==503?'Internal server error':error instanceof HttpException?error.message:'Request failed'}});
  }
}
@Injectable()
export class Envelope implements NestInterceptor {
  intercept(_context: ExecutionContext, next: CallHandler): Observable<unknown> { return next.handle().pipe(map(data=>({data}))); }
}
export async function bootstrap(): Promise<void> {
  const cfg=parseConfig(process.env);
  const app=await NestFactory.create(AppModule,{bufferLogs:true});
  const logger=pino({level:cfg.NODE_ENV==='production'?'info':'debug',redact:['req.headers.authorization','req.headers.cookie','res.headers.set-cookie']});
  app.use(pinoHttp({logger,autoLogging:true,customProps:(req:Request)=>({method:req.method,path:req.path}),serializers:{req:()=>undefined,res:(res)=>({statusCode:res.statusCode})}}));
  app.use(helmet());
  app.use(cookieParser());
  app.enableCors({origin:cfg.APP_ORIGIN,credentials:true});
  app.setGlobalPrefix('api');app.enableVersioning({type:VersioningType.URI,defaultVersion:'1'});
  app.useGlobalFilters(new ErrorFilter());app.useGlobalInterceptors(new Envelope());
  const config=new DocumentBuilder().setTitle('StreamHub API').setVersion('1').build();
  SwaggerModule.setup('api/docs',app,SwaggerModule.createDocument(app,config));
  app.enableShutdownHooks();await app.listen(cfg.PORT,'0.0.0.0');
  logger.info({port:cfg.PORT},'API started');
}
if (require.main === module) bootstrap().catch(()=>{process.stderr.write('Startup failed. Verify configuration and dependency availability.\n');process.exitCode=1});
