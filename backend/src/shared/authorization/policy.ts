import { ForbiddenError } from '../errors/app-error';

export type SubjectRole = 'USER' | 'ADMIN';

export interface AuthSubject {
  userId: string;
  role: SubjectRole;
}

export type AuthAction =
  | 'event:read'
  | 'event:manage'
  | 'event:book'
  | 'booking:read'
  | 'booking:cancel'
  | 'booking:pay'
  | 'booking:refund'
  | 'payment:read'
  | 'refund:read'
  | 'payment:reconcile'
  | 'ticket:read'
  | 'ticket:verify'
  | 'notification:read'
  | 'waitlist:join'
  | 'waitlist:read'
  | 'waitlist:cancel';

export interface AuthResource {
  ownerUserId?: string;
}

/**
 * Centralized authorization policy evaluator.
 * Isolates role and resource-ownership rules from controllers so future organizer
 * and multi-tenant policies can be added in one place.
 */
export class AuthorizationService {
  can(subject: AuthSubject, action: AuthAction, resource?: AuthResource): boolean {
    if (subject.role === 'ADMIN') {
      return true;
    }

    switch (action) {
      case 'event:read':
      case 'event:book':
      case 'notification:read':
      case 'waitlist:join':
      case 'waitlist:read':
        return true;
      case 'event:manage':
      case 'payment:reconcile':
      case 'ticket:verify':
        return false;
      case 'booking:read':
      case 'booking:cancel':
      case 'booking:pay':
      case 'booking:refund':
      case 'payment:read':
      case 'refund:read':
      case 'ticket:read':
      case 'waitlist:cancel':
        return resource?.ownerUserId !== undefined && resource.ownerUserId === subject.userId;
      default:
        return false;
    }
  }

  assertCan(subject: AuthSubject, action: AuthAction, resource?: AuthResource): void {
    if (!this.can(subject, action, resource)) {
      throw new ForbiddenError('You are not authorized to perform this action');
    }
  }
}
