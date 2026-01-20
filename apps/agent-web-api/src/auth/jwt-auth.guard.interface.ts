import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';

@Injectable()
export abstract class IJwtAuthGuard implements CanActivate {
  abstract canActivate(context: ExecutionContext): Promise<boolean> | boolean;
}
