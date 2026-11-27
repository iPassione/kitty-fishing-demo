# 美术资产清单（Assets Manifest）

> 风格基准：风格 A（彩铅水粉绘本风，参考 `docs/concepts/style_a_picture_book.jpg` 与 `docs/concepts/catfish_concept_sheet.jpg`）。
> 运行期资产已按 OPT-01 压缩。抖音小游戏暂存包通过 4 MB 预算检查；详情见 `docs/MACHINE_HANDOFF.md`。

## 已交付：首批 8 种猫猫鱼立绘（M1，全部头朝右，320×320 RGBA）

- `assets/catfish/orange_goldfish.png` — 大橘胖头鱼（已视觉验收）
- `assets/catfish/tuxedo_clown.png` — 奶牛小丑鱼（已视觉验收）
- `assets/catfish/tabby_carp.png` — 狸花小鲫鱼（已视觉验收）
- `assets/catfish/calico_koi.png` — 三花锦鲤（已视觉验收）
- `assets/catfish/sphynx_puffer.png` — 无毛猫河豚（已视觉验收）
- `assets/catfish/siamese_eel.png` — 暹罗电鳗（已视觉验收）
- `assets/catfish/ragdoll_jelly.png` — 布偶水母（已视觉验收）
- `assets/catfish/blackcat_lantern.png` — 黑猫灯笼鱼（已视觉验收）

## 已交付：4 张核心竖屏场景背景（9:16，不含小猫与浮漂，JPEG）

- `assets/scenes/bg_dandelion_creek.jpg` — 晴日蒲公英溪（已视觉验收）
- `assets/scenes/bg_sakura_lake.jpg` — 夕阳樱花湖（已视觉验收）
- `assets/scenes/bg_starlight_sea.jpg` — 午夜星光海（已视觉验收）
- `assets/scenes/bg_aquarium.jpg` — 治愈生态缸（已视觉验收）

## ART-03 已交付

- `assets/catfish/`（320×320 RGBA，头朝右；由 OPT-01 压缩）
  - 海域鱼：`bluecat_trout.png`、`mainecoon_catfish.png`、`persian_angelfish.png`、`fold_moonfish.png`、`abyssinian_comet.png`、`silver_star_whale.png`
  - 天气鱼：`frog_raincoat_cat.png`、`sunflower_ginger.png`、`milktea_sunset_carp.png`、`nebula_bombay.png`
- `assets/decor/`（384×384 RGBA）：`lotus.png`、`paper_lantern.png`、`shell_castle.png`
- `assets/ui/`（64×64 RGBA）：`icon_shell.png`、`icon_purr.png`、`tab_fishing.png`、`tab_aquarium.png`、`tab_book.png`、`tab_shop.png`、`icon_yarn.png`、`icon_map.png`

## ART-04 抖音上架物料

- `assets/ui/title_logo.png`：512×220 RGBA 透明 PNG，《小猫垂钓 / Kitty Fishing!》字标。
- `assets/store/share_card.jpg`：500×400 RGB JPEG，5:4 彩铅绘本风垂钓场景。
- `assets/store/icon_512.png`：512×512 RGB PNG，大橘抱毛线球，无字版。

## ART-05：钓鱼猫皮肤、配饰、浮漂与天气天空图层

- `assets/kitty/skin_orange_tabby.png`、`skin_calico.png`、`skin_tuxedo.png`、`skin_black_cat.png`：4 套坐姿猫咪皮肤，均为 256×256 RGBA。
- `assets/kitty/hat_straw.png`、`hat_sailor.png`、`hat_frog.png`、`hat_beret.png`、`hat_star_nightcap.png`：5 款独立帽饰贴图，均为 128×128 RGBA。
- `assets/kitty/scarf_red_plaid.png`、`scarf_bell_ribbon.png`、`scarf_fish_pendant.png`：3 款独立颈饰贴图，均为 128×128 RGBA。
- `assets/gear/bobber_yarn_ball.png`、`bobber_catnip_bell.png`、`bobber_starlight_feather.png`：3 款浮漂贴图，均为 96×96 RGBA。
- `assets/ui/icon_fish_food.png`：猫猫鱼粮背包图标，64×64 RGBA。
- `assets/scenes/sky_rainy.jpg`、`sky_sunset.jpg`、`sky_starry.jpg`：天气天空图层，均为 720×640 RGB JPEG，单张不超过 80 KB。

PNG 使用透明通道并经缩图优化；天空图底部细节较少，可用于与现有场景柔和融合。




## ART-06 拟人化钓鱼主角与木码头

- `assets/kitty/skin_orange_tabby.png`、`skin_calico.png`、`skin_tuxedo.png`、`skin_black_cat.png`：256×256 RGBA；共用坐姿与画布，附件锚点为近似对齐，毛色及花纹各异。手绘轮廓有小幅细节差异；双爪留空，可由程序绘制鱼竿。
- `assets/scenes/pier_wood.png`：320×160 RGBA；彩铅手绘暖棕木板与木桩，透明背景。; 甲板上沿归一化 y 约 24% (y=38/160)
- 皮肤归一化锚点（x/y，原点为左上）：两耳间帽饰参考 `(50%, 24%)`；颈部围巾 `(50%, 50%)`；双爪交握中心 `(约 69%, 64%)`；坐垫基线 `约 92%`。
