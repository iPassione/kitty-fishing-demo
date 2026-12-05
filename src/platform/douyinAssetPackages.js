export const DOUYIN_ASSET_PACKAGES = [
  { name: 'waters', root: 'subpackages/waters' },
  { name: 'collection', root: 'subpackages/collection' },
];

const STARTER_FISH = new Set(['orange_goldfish', 'tuxedo_clown', 'tabby_carp']);
const COLLECTION_PROPS = new Set([
  'assets/decor/sakura_branch.png',
  'assets/decor/igloo_lamp.png',
  'assets/misc/event_sakura_banner.png',
  'assets/misc/fx_sakura_petal_1.png',
  'assets/misc/fx_sakura_petal_2.png',
  'assets/misc/fx_sakura_petal_3.png',
  'assets/misc/prop_drift_note.png',
]);

/** 原始资源路径既是网页版地址，也是小游戏分包内的相对路径。 */
export function getDouyinAssetPackage(path) {
  if (/^assets\/scenes\/(?:pier_ice_walkway|ice_hole(?:_freeze_[1-3])?)\.png$/.test(path)) {
    return DOUYIN_ASSET_PACKAGES[0];
  }
  if (path.startsWith('assets/scenes/bg_') && !/^assets\/scenes\/bg_dandelion_creek\.(?:jpg|png)$/.test(path)) {
    return DOUYIN_ASSET_PACKAGES[0];
  }
  const fish = /^assets\/catfish\/([a-z0-9_]+)\.png$/.exec(path);
  if (fish && !STARTER_FISH.has(fish[1])) return DOUYIN_ASSET_PACKAGES[1];
  if (/^assets\/catfish\/jormungandr_parts\/[a-z0-9_]+\.png$/.test(path)) return DOUYIN_ASSET_PACKAGES[1];
  if (COLLECTION_PROPS.has(path)) return DOUYIN_ASSET_PACKAGES[1];
  if (path === 'assets/kitty/hat_straw.png' || path === 'assets/kitty/rig/accessories/hat_straw.png') return null;
  if (path.startsWith('assets/kitty/') &&
      !/^assets\/kitty\/(?:skin_orange_tabby\.png$|rig\/rig\.json$|rig\/orange_tabby\/)/.test(path)) {
    return DOUYIN_ASSET_PACKAGES[1];
  }
  return null;
}

/** 每个分包只请求一次，等宿主确认加载完成后才创建包中的贴图。 */
export function createMiniGameAssetResolver(api, { assumePackagePaths = false } = {}) {
  const loads = new Map();
  return (path) => {
    const pack = getDouyinAssetPackage(path);
    if (!pack) return path;
    const staged = `${pack.root}/${path}`;
    if (typeof api?.loadSubpackage !== 'function') return assumePackagePaths ? staged : null;
    if (!loads.has(pack.name)) {
      const load = new Promise((resolve) => {
        try {
          api.loadSubpackage({
            name: pack.name,
            success: () => resolve(true),
            fail: () => resolve(false),
          });
        } catch {
          resolve(false);
        }
      });
      loads.set(pack.name, load);
    }
    return loads.get(pack.name).then((ready) => ready ? staged : null);
  };
}

export function createDouyinAssetResolver(api) {
  // 抖音旧客户端使用兼容整包，资源仍保留分包目录前缀。
  return createMiniGameAssetResolver(api, { assumePackagePaths: true });
}
