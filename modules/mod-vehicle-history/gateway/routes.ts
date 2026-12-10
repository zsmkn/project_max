// CAF-26M mod-vehicle-history Gateway 路由掛載點參照。
// 完整實作位於專案根目錄 gateway/src/routes.ts，由 caf26m 裝配器於產出專案時整合。
export const MODULE_GATEWAY_SPEC = {
  moduleId: 'mod-vehicle-history',
  sourceRoutes: '../../gateway/src/routes.ts',
  internalLoopbackRoles: ['regulator', 'insurer'],
} as const;
