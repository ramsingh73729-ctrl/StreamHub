import { Controller, Get, HttpException, HttpStatus } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Resources } from './resources';
@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(private readonly resources: Resources) {}
  @Get('live') @ApiOperation({summary:'Application liveness'})
  live(): {status:string} { return {status:'ok'}; }
  @Get('ready') @ApiOperation({summary:'PostgreSQL and Redis readiness'})
  async ready(): Promise<{status:string;database:string;redis:string}> {
    const [db, redis] = await Promise.allSettled([this.resources.prisma.$queryRaw`SELECT 1`,this.resources.redis.ping()]);
    if(db.status!=='fulfilled'||redis.status!=='fulfilled'||redis.value!=='PONG') throw new HttpException('Dependencies unavailable',HttpStatus.SERVICE_UNAVAILABLE);
    return {status:'ok',database:'ok',redis:'ok'};
  }
}
