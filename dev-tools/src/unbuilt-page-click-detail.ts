import type { BusDevContext } from './utils/eventBus';

export interface UnbuiltPageClickDetail {
  path: string;
  scrollToId?: string;
  sourceHref?: string;
  sourceDevContext?: BusDevContext;
}
