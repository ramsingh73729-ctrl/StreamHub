import { CanActivate, ExecutionContext, ForbiddenException, Injectable, SetMetadata, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserRole } from '@prisma/client';
import { Resources } from '../resources';
import { parseConfig } from '../config';
import { AccessTokens } from './crypto';
import type {Request} from 'express';
export const Roles=(...roles:UserRole[])=>SetMetadata('roles',roles);
export type AuthenticatedRequest=Request & {streamhubUser?:{id:string;email:string;displayName:string;role:UserRole}};
@Injectable()
export class AuthGuard implements CanActivate {
 constructor(private readonly resources:Resources){}
 async canActivate(context:ExecutionContext):Promise<boolean>{
  const req=context.switchToHttp().getRequest<AuthenticatedRequest>();
  const bearer=req.headers.authorization;if(!bearer?.startsWith('Bearer '))throw new UnauthorizedException('Invalid credentials');
  let claims;try{claims=await new AccessTokens(parseConfig(process.env).ACCESS_TOKEN_SECRET).verify(bearer.slice(7))}catch{throw new UnauthorizedException('Invalid credentials')}
  const session=await this.resources.prisma.session.findUnique({where:{id:claims.sid},include:{user:true}});
  if(!session||session.userId!==claims.sub||session.revokedAt||session.expiresAt<=new Date()||session.user.deletedAt||session.user.role!==claims.role)throw new UnauthorizedException('Invalid credentials');
  const u=session.user;req.streamhubUser={id:u.id,email:u.email,displayName:u.displayName,role:u.role};return true;
 }
}
@Injectable()
export class RolesGuard implements CanActivate {
 constructor(private readonly reflector:Reflector){}
 canActivate(context:ExecutionContext):boolean {
  const required=this.reflector.getAllAndOverride<UserRole[]>('roles',[context.getHandler(),context.getClass()])||[];
  if(!required.length)return true;
  const user=context.switchToHttp().getRequest<AuthenticatedRequest>().streamhubUser;
  if(!user || !required.includes(user.role))throw new ForbiddenException('Insufficient permissions');return true;
 }
}
