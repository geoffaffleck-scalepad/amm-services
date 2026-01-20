import { Injectable } from '@nestjs/common';

@Injectable()
export abstract class ICognitoAuthService {
  abstract signUp(email: string, password: string): Promise<any>;
  abstract confirmSignUp(username: string, confirmationCode: string): Promise<any>;
  abstract initiateAuth(username: string, password: string): Promise<any>;
  abstract respondToAuthChallenge(opts: {
    challengeName: string;
    session: string;
    username: string;
    newPassword?: string;
    mfaCode?: string;
  }): Promise<any>;
  abstract refresh(refreshToken: string): Promise<any>;
}
