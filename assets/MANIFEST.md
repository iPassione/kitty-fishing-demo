# 美术资产清单（Assets Manifest）

> 风格基准：风格 A（彩铅水粉绘本风，参考 `docs/concepts/style_a_picture_book.jpg` 与 `docs/concepts/catfish_concept_sheet.jpg`）。
> 运行期资产已按 OPT-01 压缩，再按 DS-02 压到主包余量 739.8 KB（详见文末「DS-02 包体减重」）。抖音小游戏暂存包通过 4 MB 预算检查；详情见 `docs/MACHINE_HANDOFF.md`。

## 已交付：首批 8 种猫猫鱼立绘（M1，全部头朝右，256×256 RGBA）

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

- `assets/catfish/`（256×256 RGBA，头朝右；由 OPT-01 压缩，DS-02 降到 256）
  - 海域鱼：`bluecat_trout.png`、`mainecoon_catfish.png`、`persian_angelfish.png`、`fold_moonfish.png`、`abyssinian_comet.png`、`silver_star_whale.png`
  - 天气鱼：`frog_raincoat_cat.png`、`sunflower_ginger.png`、`milktea_sunset_carp.png`、`nebula_bombay.png`
- `assets/decor/`（256×256 RGBA）：`lotus.png`、`paper_lantern.png`、`shell_castle.png`
- `assets/ui/`（64×64 RGBA）：`icon_shell.png`、`icon_purr.png`、`tab_fishing.png`、`tab_aquarium.png`、`tab_book.png`、`tab_shop.png`、`icon_yarn.png`、`icon_map.png`

## ART-04 抖音上架物料

- `assets/ui/title_logo.png`：512×220 RGBA 透明 PNG，《小猫垂钓 / Kitty Fishing!》字标。
- `assets/store/share_card.jpg`：500×400 RGB JPEG，5:4 彩铅绘本风垂钓场景。
- `assets/store/icon_512.png`：512×512 RGB PNG，大橘抱毛线球，无字版。

## ART-05：钓鱼猫皮肤、配饰、浮漂与天气天空图层

- `assets/kitty/skin_orange_tabby.png`、`skin_calico.png`、`skin_tuxedo.png`、`skin_black_cat.png`：4 套坐姿猫咪皮肤，均为 256×256 RGBA。
- `assets/kitty/hat_straw.png`、`hat_sailor.png`、`hat_frog.png`、`hat_beret.png`、`hat_star_nightcap.png`：5 款独立帽饰贴图，均为 128×128 RGBA。
- （原 3 款独立颈饰贴图 `scarf_*` 已在 DS-15 里随颈部槽改成尾巴槽一起删除，现由 `tail_*` 取代。）
- `assets/gear/bobber_yarn_ball.png`、`bobber_catnip_bell.png`、`bobber_starlight_feather.png`：3 款浮漂贴图，均为 96×96 RGBA。
- `assets/ui/icon_fish_food.png`：猫猫鱼粮背包图标，64×64 RGBA。
- `assets/scenes/sky_rainy.jpg`、`sky_sunset.jpg`、`sky_starry.jpg`：天气天空图层，均为 720×640 RGB JPEG，单张不超过 80 KB。

PNG 使用透明通道并经缩图优化；天空图底部细节较少，可用于与现有场景柔和融合。




## ART-06 拟人化钓鱼主角与木码头

- `assets/kitty/skin_orange_tabby.png`、`skin_calico.png`、`skin_tuxedo.png`、`skin_black_cat.png`：256×256 RGBA；共用坐姿与画布，附件锚点为近似对齐，毛色及花纹各异。手绘轮廓有小幅细节差异；双爪留空，可由程序绘制鱼竿。
- `assets/scenes/pier_wood.png`：320×160 RGBA；彩铅手绘暖棕木板与木桩，透明背景。; 甲板上沿归一化 y 约 24% (y=38/160)
- 皮肤归一化锚点（x/y，原点为左上）：两耳间帽饰参考 `(50%, 24%)`；颈部围巾 `(50%, 50%)`；双爪交握中心 `(约 69%, 64%)`；坐垫基线 `约 92%`。

## DS-02 包体减重（2026-11-27）

`node minigame/build.mjs` 从 **4.10 MB（超出 103.5 KB）** 降到 **3.28 MB（余量 739.8 KB）**。
只做降采样与重压，没有换图、没有改文件名、没有动 `assets/scenes/` 的 4 张背景。

| 组 | 处理 | 尺寸 | 体积 |
| --- | --- | --- | --- |
| `assets/catfish/*.png`（18 张） | `tools/optimize_assets.py --write --fish-max 256`，LANCZOS 降采样 + `optimize=True, compress_level=9` | 320→256 | 1904.6 KB → 1284.2 KB |
| `assets/decor/*.png`（3 张） | 同上手法长边缩到 256（脚本的 `plan_other_png` 不降采样，用一次性脚本处理） | 384→256 | 428.8 KB → 202.2 KB |

**为什么是 256**：鱼最大绘制尺寸出现在「钓起弹窗」——`CATFISH_SPRITE_BOX = 72` × `scale 1.55` × `dpr 2` ≈ 223 device px；
摆件最大是 `shell_castle` 的 128 逻辑 px × `dpr 2` = 256 device px。256 仍 ≥ 实际渲染像素，所以显示不出差异。

**验证**：把压缩前后按实际显示尺寸缩放并合成到水体底色上逐像素比对（21 张全量）——
猫猫鱼最大通道差 5～9/255，差值 >8/255 的像素最多 0.004%（仅 `tabby_carp` 一张）；摆件完全为 0。对比图见 DS-02 的 PR。

**没有压缩的部分**：`assets/scenes/` 的 4 张 720×1280 背景（全屏铺底，压了看得出）、
`assets/ui/title_logo.png`（字标，边缘锐度敏感）、`assets/kitty/` 的皮肤与配饰（贴在 256 画布上，已接近 1:1）。
若后续还要余量，优先走 GPT-05 的分包，而不是继续压这几张。

**原图备份**：`assets/.art-tmp/original/`（已在 `.gitignore` 中，不入库）。

<!-- DS01:MANIFEST:BEGIN -->

## 管线自动清单（tools/asset_pipeline）

> 共 137 个文件 / 5.28 MB ｜ 生成时间 2026-12-05 09:17 ｜ 手改会被下次运行覆盖

| 文件 | 组 | 尺寸 | 体积 | 来源 |
| --- | --- | --- | --- | --- |
| `assets/catfish/angora_moonpalace_bream.png` | catfish | 307×307 | 78.4 KB | DS-14 |
| `assets/catfish/aurora_leopard_ray.png` | catfish | 358×358 | 121.1 KB | DS-09 |
| `assets/catfish/bengal_catfish.png` | catfish | 256×256 | 56.4 KB | DS-09 |
| `assets/catfish/blackcat_lantern.png` | catfish | 307×307 | 97.7 KB | IMG-08 |
| `assets/catfish/bluecat_trout.png` | catfish | 256×256 | 57.7 KB | DS-09 |
| `assets/catfish/british_pomfret.png` | catfish | 256×256 | 64.6 KB | DS-09 |
| `assets/catfish/chinchilla_butterfly.png` | catfish | 256×256 | 86.4 KB | DS-09 |
| `assets/catfish/chinchilla_sturgeon.png` | catfish | 307×307 | 67.2 KB | DS-09 |
| `assets/catfish/curl_flounder.png` | catfish | 256×256 | 26.8 KB | DS-17 |
| `assets/catfish/devon_seahorse.png` | catfish | 256×256 | 69.5 KB | DS-09 |
| `assets/catfish/eurasian_herring.png` | catfish | 256×256 | 23.8 KB | DS-17 |
| `assets/catfish/exotic_dragongate_carp.png` | catfish | 307×307 | 102.0 KB | DS-14 |
| `assets/catfish/forest_pike.png` | catfish | 256×256 | 71.0 KB | DS-09 |
| `assets/catfish/freya_twin_salmon.png` | catfish | 307×307 | 78.9 KB | DS-17 |
| `assets/catfish/himalayan_char.png` | catfish | 256×256 | 48.8 KB | DS-17 |
| `assets/catfish/jormungandr.png` | catfish | 358×358 | 173.8 KB | DS-17 |
| `assets/catfish/jormungandr_head.png` | catfish | 256×256 | 65.9 KB | DS-17 |
| `assets/catfish/jormungandr_parts/body_arc_ice.png` | catfish | 512×256 | 35.4 KB | DS-18 |
| `assets/catfish/jormungandr_parts/body_corner.png` | catfish | 192×192 | 18.3 KB | DS-18 |
| `assets/catfish/jormungandr_parts/body_straight.png` | catfish | 256×96 | 16.7 KB | DS-18 |
| `assets/catfish/jormungandr_parts/body_tail.png` | catfish | 192×96 | 22.7 KB | DS-18 |
| `assets/catfish/jormungandr_parts/head_bite.png` | catfish | 384×256 | 87.6 KB | DS-18 |
| `assets/catfish/jormungandr_parts/paw_raised.png` | catfish | 192×192 | 10.7 KB | DS-18 |
| `assets/catfish/jormungandr_parts/ring_arc_large.png` | catfish | 2048×768 | 221.5 KB | DS-18 |
| `assets/catfish/jormungandr_parts/ring_head_bite_large.png` | catfish | 768×640 | 109.4 KB | DS-18 |
| `assets/catfish/laperm_whisker_fish.png` | catfish | 256×256 | 53.0 KB | DS-14 |
| `assets/catfish/lioncat_redfin.png` | catfish | 256×256 | 55.8 KB | DS-14 |
| `assets/catfish/lynx_icefish.png` | catfish | 256×256 | 32.6 KB | DS-17 |
| `assets/catfish/mainecoon_catfish.png` | catfish | 256×256 | 50.5 KB | IMG-08 |
| `assets/catfish/mandarin_tabby.png` | catfish | 256×256 | 71.1 KB | DS-09 |
| `assets/catfish/mau_lotus_lantern.png` | catfish | 256×256 | 61.2 KB | DS-14 |
| `assets/catfish/milktea_sunset_carp.png` | catfish | 256×256 | 68.7 KB | IMG-08 |
| `assets/catfish/munchkin_bitterling.png` | catfish | 256×256 | 50.5 KB | DS-14 |
| `assets/catfish/narwhal_cat.png` | catfish | 307×307 | 49.2 KB | DS-17 |
| `assets/catfish/nebula_bombay.png` | catfish | 256×256 | 66.5 KB | IMG-08 |
| `assets/catfish/ninelives_dragon.png` | catfish | 358×358 | 118.5 KB | DS-09 |
| `assets/catfish/orange_goldfish.png` | catfish | 256×256 | 77.0 KB | IMG-08 |
| `assets/catfish/pallas_wolffish.png` | catfish | 256×256 | 24.9 KB | DS-17 |
| `assets/catfish/ragdoll_jelly.png` | catfish | 256×256 | 81.0 KB | DS-09 |
| `assets/catfish/rex_anglerfish.png` | catfish | 256×256 | 37.3 KB | DS-17 |
| `assets/catfish/russianblue_mist_perch.png` | catfish | 256×256 | 53.5 KB | DS-14 |
| `assets/catfish/shorthair_cloud_crucian.png` | catfish | 256×256 | 51.9 KB | DS-14 |
| `assets/catfish/siamese_eel.png` | catfish | 256×256 | 36.5 KB | DS-09 |
| `assets/catfish/siberian_kun.png` | catfish | 358×358 | 148.7 KB | DS-14 |
| `assets/catfish/silver_minnow.png` | catfish | 256×256 | 40.3 KB | DS-09 |
| `assets/catfish/snowshoe_cod.png` | catfish | 256×256 | 38.9 KB | DS-17 |
| `assets/catfish/somali_wenyao.png` | catfish | 307×307 | 91.4 KB | DS-14 |
| `assets/catfish/sphynx_puffer.png` | catfish | 256×256 | 95.6 KB | IMG-08 |
| `assets/catfish/tabby_loach.png` | catfish | 256×256 | 38.0 KB | DS-09 |
| `assets/catfish/tuxedo_clown.png` | catfish | 256×256 | 83.1 KB | IMG-08 |
| `assets/catfish/van_arowana.png` | catfish | 307×307 | 78.2 KB | DS-09 |
| `assets/catfish/yule_black_cat.png` | catfish | 307×307 | 46.5 KB | DS-17 |
| `assets/decor/igloo_lamp.png` | decor | 256×256 | 10.5 KB | DS-17 |
| `assets/decor/sakura_branch.png` | decor | 256×256 | 63.4 KB | DS-13 |
| `assets/gear/bobber_golden_lure.png` | gear | 96×96 | 11.5 KB | DS-04 |
| `assets/gear/rod_charm_bell_tassel.png` | gear | 128×128 | 2.8 KB | DS-14 |
| `assets/gear/rod_charm_glass_fish.png` | gear | 128×128 | 3.3 KB | DS-14 |
| `assets/gear/rod_charm_moon_pearl.png` | gear | 128×128 | 3.9 KB | DS-14 |
| `assets/gear/rod_charm_paper_star.png` | gear | 128×128 | 13.0 KB | IMG-10 |
| `assets/gear/rod_charm_seashell.png` | gear | 128×128 | 17.1 KB | IMG-10 |
| `assets/kitty/rig/accessories/back_canvas_backpack.png` | kitty | 256×256 | 18.2 KB | IMG-10 |
| `assets/kitty/rig/accessories/back_sakura_cape.png` | kitty | 256×256 | 18.8 KB | IMG-10 |
| `assets/kitty/rig/accessories/face_amber_sunglasses.png` | kitty | 256×256 | 5.4 KB | IMG-10 |
| `assets/kitty/rig/accessories/face_round_glasses.png` | kitty | 256×256 | 4.4 KB | IMG-10 |
| `assets/kitty/rig/accessories/hat_beret.png` | kitty | 256×256 | 11.8 KB | DS-05 |
| `assets/kitty/rig/accessories/hat_frog.png` | kitty | 256×256 | 28.3 KB | DS-05 |
| `assets/kitty/rig/accessories/hat_head_sakura_hairpin.png` | kitty | 256×256 | 3.3 KB | DS-15 |
| `assets/kitty/rig/accessories/hat_sailor.png` | kitty | 256×256 | 19.1 KB | DS-05 |
| `assets/kitty/rig/accessories/hat_star_nightcap.png` | kitty | 256×256 | 37.4 KB | IMG-10 |
| `assets/kitty/rig/accessories/hat_straw.png` | kitty | 256×256 | 20.3 KB | DS-05 |
| `assets/kitty/rig/accessories/hat_viking_horns.png` | kitty | 256×256 | 24.2 KB | DS-17 |
| `assets/kitty/rig/accessories/tail_bell_ribbon.png` | kitty | 256×256 | 3.2 KB | DS-15 |
| `assets/kitty/rig/accessories/tail_blue_fish_charm.png` | kitty | 256×256 | 2.6 KB | DS-15 |
| `assets/kitty/rig/accessories/tail_brass_bell.png` | kitty | 256×256 | 2.2 KB | DS-15 |
| `assets/kitty/rig/accessories/tail_fish_pendant.png` | kitty | 256×256 | 4.5 KB | DS-15 |
| `assets/kitty/rig/accessories/tail_red_plaid_bow.png` | kitty | 256×256 | 3.0 KB | DS-15 |
| `assets/kitty/rig/black_cat/arm_front.png` | kitty | 256×256 | 6.4 KB | DS-10 |
| `assets/kitty/rig/black_cat/body.png` | kitty | 256×256 | 27.3 KB | DS-10 |
| `assets/kitty/rig/black_cat/head.png` | kitty | 256×256 | 24.5 KB | DS-10 |
| `assets/kitty/rig/black_cat/tail.png` | kitty | 256×256 | 8.5 KB | DS-10 |
| `assets/kitty/rig/calico/arm_front.png` | kitty | 256×256 | 7.5 KB | DS-05 |
| `assets/kitty/rig/calico/body.png` | kitty | 256×256 | 33.1 KB | DS-05 |
| `assets/kitty/rig/calico/head.png` | kitty | 256×256 | 29.1 KB | DS-05 |
| `assets/kitty/rig/calico/tail.png` | kitty | 256×256 | 9.8 KB | DS-05 |
| `assets/kitty/rig/orange_tabby/arm_front.png` | kitty | 256×256 | 8.0 KB | DS-05 |
| `assets/kitty/rig/orange_tabby/body.png` | kitty | 256×256 | 32.5 KB | DS-05 |
| `assets/kitty/rig/orange_tabby/head.png` | kitty | 256×256 | 28.6 KB | DS-05 |
| `assets/kitty/rig/orange_tabby/tail.png` | kitty | 256×256 | 9.5 KB | DS-05 |
| `assets/kitty/rig/tuxedo/arm_front.png` | kitty | 256×256 | 7.5 KB | DS-05 |
| `assets/kitty/rig/tuxedo/body.png` | kitty | 256×256 | 31.9 KB | DS-05 |
| `assets/kitty/rig/tuxedo/head.png` | kitty | 256×256 | 28.9 KB | DS-05 |
| `assets/kitty/rig/tuxedo/tail.png` | kitty | 256×256 | 9.3 KB | DS-05 |
| `assets/misc/event_sakura_banner.png` | misc | 640×200 | 92.7 KB | DS-13 |
| `assets/misc/fx_gold_sparkle.png` | misc | 128×128 | 5.4 KB | DS-04 |
| `assets/misc/fx_sakura_petal_1.png` | misc | 32×32 | 2.1 KB | DS-13 |
| `assets/misc/fx_sakura_petal_2.png` | misc | 32×32 | 2.1 KB | DS-13 |
| `assets/misc/fx_sakura_petal_3.png` | misc | 32×32 | 1.5 KB | DS-13 |
| `assets/misc/prop_checkin_gift.png` | misc | 192×192 | 55.2 KB | DS-13 |
| `assets/misc/prop_checkin_stamp.png` | misc | 96×96 | 18.6 KB | DS-13 |
| `assets/misc/prop_drift_bottle.png` | misc | 96×96 | 12.6 KB | DS-13 |
| `assets/misc/prop_drift_note.png` | misc | 320×240 | 78.5 KB | DS-13 |
| `assets/misc/showcase_cabinet.png` | misc | 384×384 | 139.8 KB | DS-04 |
| `assets/scenes/basket_empty.png` | scenes | 224×224 | 15.5 KB | DS-16 |
| `assets/scenes/basket_full.png` | scenes | 224×224 | 17.7 KB | DS-16 |
| `assets/scenes/basket_half.png` | scenes | 224×224 | 13.1 KB | DS-16 |
| `assets/scenes/bg_aurora_fjord.jpg` | scenes | 941×1672 | 263.7 KB | DS-17 |
| `assets/scenes/bg_misty_pool.jpg` | scenes | 941×1672 | 202.2 KB | IMG-03 |
| `assets/scenes/bg_yunmeng_marsh.jpg` | scenes | 941×1672 | 189.1 KB | DS-14 |
| `assets/scenes/ice_hole.png` | scenes | 256×128 | 5.6 KB | DS-17 |
| `assets/scenes/ice_hole_freeze_1.png` | scenes | 256×128 | 6.0 KB | DS-17 |
| `assets/scenes/ice_hole_freeze_2.png` | scenes | 256×128 | 6.5 KB | DS-17 |
| `assets/scenes/ice_hole_freeze_3.png` | scenes | 256×128 | 6.1 KB | DS-17 |
| `assets/scenes/pier_ice_walkway.png` | scenes | 320×160 | 53.8 KB | DS-17 |
| `assets/ui/badge_aquarium.png` | ui | 96×96 | 4.4 KB | DS-13 |
| `assets/ui/badge_collection.png` | ui | 96×96 | 4.0 KB | DS-13 |
| `assets/ui/badge_events.png` | ui | 96×96 | 3.9 KB | DS-13 |
| `assets/ui/badge_fishing.png` | ui | 96×96 | 3.8 KB | DS-13 |
| `assets/ui/badge_kitty.png` | ui | 96×96 | 3.8 KB | DS-13 |
| `assets/ui/badge_locked.png` | ui | 96×96 | 3.6 KB | DS-13 |
| `assets/ui/food_pellet.png` | ui | 32×32 | 2.2 KB | DS-04 |
| `assets/ui/guide_paw_open.png` | ui | 128×128 | 1.4 KB | DS-17 |
| `assets/ui/guide_paw_press.png` | ui | 128×128 | 1.8 KB | DS-17 |
| `assets/ui/icon_calendar.png` | ui | 64×64 | 1.6 KB | DS-13 |
| `assets/ui/icon_camera.png` | ui | 64×64 | 7.5 KB | DS-04 |
| `assets/ui/icon_legend_ad_boost.png` | ui | 64×64 | 1.8 KB | DS-14 |
| `assets/ui/icon_legend_incense.png` | ui | 64×64 | 1.5 KB | DS-14 |
| `assets/ui/icon_trophy.png` | ui | 64×64 | 2.0 KB | DS-13 |
| `assets/ui/mark_caught.png` | ui | 64×64 | 3.9 KB | DS-04 |
| `assets/ui/mark_giant.png` | ui | 64×64 | 5.6 KB | DS-04 |
| `assets/ui/mark_golden.png` | ui | 64×64 | 5.6 KB | DS-04 |
| `assets/ui/mark_huge.png` | ui | 64×64 | 7.8 KB | DS-04 |
| `assets/ui/trait_clingy.png` | ui | 48×48 | 1.1 KB | DS-13 |
| `assets/ui/trait_curious.png` | ui | 48×48 | 1.3 KB | DS-13 |
| `assets/ui/trait_greedy.png` | ui | 48×48 | 1.2 KB | DS-13 |
| `assets/ui/trait_lazy.png` | ui | 48×48 | 1.3 KB | DS-13 |
| `assets/ui/trait_playful.png` | ui | 48×48 | 1.2 KB | DS-13 |
| `assets/ui/trait_shy.png` | ui | 48×48 | 1.4 KB | DS-13 |

<!-- DS01:MANIFEST:END -->
