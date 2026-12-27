import { groupAllowsOperations } from './group-policy';
import type { Settings } from './config';

// Reports contain store totals and operator activity. A public notification
// destination must not implicitly become a financial reporting destination.
export function canSendReportToDestination(settings:Pick<Settings,'destinations'|'users'|'roles'>,index:number) {
  const destination=settings.destinations[index];
  if(!destination)return false;
  if(destination.chatId.startsWith('-'))
    return destination.showCustomerDetails===true&&groupAllowsOperations(destination);
  return settings.users.includes(destination.chatId)&&
    ['operator','admin'].includes(settings.roles[destination.chatId]??'viewer');
}
