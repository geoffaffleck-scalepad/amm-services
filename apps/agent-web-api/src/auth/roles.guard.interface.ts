import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';

@Injectable()
export abstract class IRolesGuard implements CanActivate {
  abstract canActivate(context: ExecutionContext): Promise<boolean> | boolean;
}
