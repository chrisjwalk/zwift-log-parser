# Changelog

## [0.8.0](https://github.com/chrisjwalk/zwift-log-parser/compare/zwift-log-parser-v0.7.0...zwift-log-parser-v0.8.0) (2026-12-26)


### Features

* adopt the opentui survey patterns — text utils, scrollable picker, modal stack, layered keybindings ([#124](https://github.com/chrisjwalk/zwift-log-parser/issues/124)) ([4e1aa08](https://github.com/chrisjwalk/zwift-log-parser/commit/4e1aa0848d1744c6c3d3319c948cb16ae6286e48))
* command registry with self-syncing key hints ([#122](https://github.com/chrisjwalk/zwift-log-parser/issues/122)) ([0887b82](https://github.com/chrisjwalk/zwift-log-parser/commit/0887b828ef81a0a34180631d3aec8db1a53fc469)), refs [#113](https://github.com/chrisjwalk/zwift-log-parser/issues/113)
* mouse interaction for tabs, world chips, and the log picker ([#108](https://github.com/chrisjwalk/zwift-log-parser/issues/108)) ([0589594](https://github.com/chrisjwalk/zwift-log-parser/commit/0589594771f040aa110389418b548f21846ba6fc)), refs [#107](https://github.com/chrisjwalk/zwift-log-parser/issues/107)
* parse fit activity files for performance data ([#126](https://github.com/chrisjwalk/zwift-log-parser/issues/126)) ([185d5a5](https://github.com/chrisjwalk/zwift-log-parser/commit/185d5a5b751d1e241c6c1b88b4b35b58a867fc39)), refs [#91](https://github.com/chrisjwalk/zwift-log-parser/issues/91)


### Bug Fixes

* **core:** add missing launcherVersion to launcher stats initializer ([#121](https://github.com/chrisjwalk/zwift-log-parser/issues/121)) ([85d5594](https://github.com/chrisjwalk/zwift-log-parser/commit/85d5594c8dc98db79b1426ff49abd222b01339a8)), refs [#111](https://github.com/chrisjwalk/zwift-log-parser/issues/111)

## [0.7.0](https://github.com/chrisjwalk/zwift-log-parser/compare/zwift-log-parser-v0.6.0...zwift-log-parser-v0.7.0) (2026-12-12)


### Features

* add a Diagnostics tab with the full tip list ([#100](https://github.com/chrisjwalk/zwift-log-parser/issues/100)) ([cfde0eb](https://github.com/chrisjwalk/zwift-log-parser/commit/cfde0ebf6c616ac7d7537f2e3fab174f623ae220)), closes [#99](https://github.com/chrisjwalk/zwift-log-parser/issues/99)
* adopt missing Log.txt extractions from open-source Zwiftalizer ([#98](https://github.com/chrisjwalk/zwift-log-parser/issues/98)) ([bf07e53](https://github.com/chrisjwalk/zwift-log-parser/commit/bf07e53906e4060e528640b005eb154b7577a47a))
* detect ANT+ consecutive-fail runs and dying-battery patterns ([#106](https://github.com/chrisjwalk/zwift-log-parser/issues/106)) ([b6c1ab2](https://github.com/chrisjwalk/zwift-log-parser/commit/b6c1ab21aaa7763d490221cf3651ee9539733683)), closes [#105](https://github.com/chrisjwalk/zwift-log-parser/issues/105)
* game card — equipment, group events, training plans, ride-ons ([#94](https://github.com/chrisjwalk/zwift-log-parser/issues/94)) ([5170979](https://github.com/chrisjwalk/zwift-log-parser/commit/51709795266857d6f3331357e39e6eaf744effb7))
* port more Zwiftalizer diagnostic rules onto existing data ([#102](https://github.com/chrisjwalk/zwift-log-parser/issues/102)) ([0dd1fe0](https://github.com/chrisjwalk/zwift-log-parser/commit/0dd1fe018bf9ca6e5b1eedbb86840d7cb0a9e495))


### Bug Fixes

* world naming, route selection, and BLE disconnect classification ([#104](https://github.com/chrisjwalk/zwift-log-parser/issues/104)) ([f5eacca](https://github.com/chrisjwalk/zwift-log-parser/commit/f5eaccaa82ba58311c6cf1bd67783673ff533ba9)), closes [#103](https://github.com/chrisjwalk/zwift-log-parser/issues/103)

## [0.6.0](https://github.com/chrisjwalk/zwift-log-parser/compare/zwift-log-parser-v0.5.0...zwift-log-parser-v0.6.0) (2026-12-05)


### Features

* configurable logs directory, live toggle in the UI, launcher log card ([#86](https://github.com/chrisjwalk/zwift-log-parser/issues/86)) ([850d31a](https://github.com/chrisjwalk/zwift-log-parser/commit/850d31a6ef0d937351432d51bf025d7339d7c549))
* live view mode — --watch re-parses the log as Zwift writes ([#82](https://github.com/chrisjwalk/zwift-log-parser/issues/82)) ([befd9fd](https://github.com/chrisjwalk/zwift-log-parser/commit/befd9fdfab1289698f278be6d58ab38630398ca1)), closes [#81](https://github.com/chrisjwalk/zwift-log-parser/issues/81)
* report radio failures (ANT+) and per-minute UDP traffic ([#78](https://github.com/chrisjwalk/zwift-log-parser/issues/78)) ([b6ea0ba](https://github.com/chrisjwalk/zwift-log-parser/commit/b6ea0baa1dd4d662248b634029b4dd14df8cdb3d)), closes [#77](https://github.com/chrisjwalk/zwift-log-parser/issues/77)
* sessions card lists every log in the configured directory ([#89](https://github.com/chrisjwalk/zwift-log-parser/issues/89)) ([3dcd3a5](https://github.com/chrisjwalk/zwift-log-parser/commit/3dcd3a54c09cc23321327092aad29822676c5842)), closes [#87](https://github.com/chrisjwalk/zwift-log-parser/issues/87)


### Bug Fixes

* dashboard fits any terminal height — capped tips, collapsible chart ([#80](https://github.com/chrisjwalk/zwift-log-parser/issues/80)) ([330c36b](https://github.com/chrisjwalk/zwift-log-parser/commit/330c36b53b9f2bf4956987a74dc379c7650f2970))
* pass the logs directory to the dashboard so the sessions card shows ([#90](https://github.com/chrisjwalk/zwift-log-parser/issues/90)) ([6241936](https://github.com/chrisjwalk/zwift-log-parser/commit/62419362f150ca88e60f215c89f8925947a044c2)), closes [#87](https://github.com/chrisjwalk/zwift-log-parser/issues/87)

## [0.5.0](https://github.com/chrisjwalk/zwift-log-parser/compare/zwift-log-parser-v0.4.2...zwift-log-parser-v0.5.0) (2026-12-05)


### Features

* generate standalone HTML reports with stats and FPS charts ([#69](https://github.com/chrisjwalk/zwift-log-parser/issues/69)) ([9249dc4](https://github.com/chrisjwalk/zwift-log-parser/commit/9249dc4b549541be54f99923e7080abd7a5109a3)), closes [#40](https://github.com/chrisjwalk/zwift-log-parser/issues/40)
* interactive dashboard TUI — dual-mode UX, built-in picker, report-style sections ([#74](https://github.com/chrisjwalk/zwift-log-parser/issues/74)) ([69d1248](https://github.com/chrisjwalk/zwift-log-parser/commit/69d1248681d613fc70908312ea637fd7712a6c8f))
* multi-log comparison report — config changes vs FPS ([#73](https://github.com/chrisjwalk/zwift-log-parser/issues/73)) ([57e493a](https://github.com/chrisjwalk/zwift-log-parser/commit/57e493adbd10e5e2fc07a1325d4aeada8e7b6600)), closes [#67](https://github.com/chrisjwalk/zwift-log-parser/issues/67)
* performance score and diagnostic tips in reports ([#71](https://github.com/chrisjwalk/zwift-log-parser/issues/71)) ([7d00e56](https://github.com/chrisjwalk/zwift-log-parser/commit/7d00e563f3b37a75dd52ddf44e0ec1e32280f629))


### Bug Fixes

* exempt release-please commits from the issue-reference rule ([#76](https://github.com/chrisjwalk/zwift-log-parser/issues/76)) ([61b41d3](https://github.com/chrisjwalk/zwift-log-parser/commit/61b41d37a25ede0fd811118cc0040c22a95818fc)), closes [#75](https://github.com/chrisjwalk/zwift-log-parser/issues/75)

## [0.4.2](https://github.com/chrisjwalk/zwift-log-parser/compare/zwift-log-parser-v0.4.1...zwift-log-parser-v0.4.2) (2026-12-03)


### Bug Fixes

* add always() to the release job condition (closes [#60](https://github.com/chrisjwalk/zwift-log-parser/issues/60)) ([#61](https://github.com/chrisjwalk/zwift-log-parser/issues/61)) ([5d376ff](https://github.com/chrisjwalk/zwift-log-parser/commit/5d376fffa5b8c54cc50bbda3a1ec1e6d95b4b931))
* consolidate release-please and release jobs into one workflow (closes [#57](https://github.com/chrisjwalk/zwift-log-parser/issues/57)) ([#58](https://github.com/chrisjwalk/zwift-log-parser/issues/58)) ([d15116a](https://github.com/chrisjwalk/zwift-log-parser/commit/d15116a55df5064feee757d85892b87d07da2d9b))

## [0.4.1](https://github.com/chrisjwalk/zwift-log-parser/compare/zwift-log-parser-v0.4.0...zwift-log-parser-v0.4.1) (2026-12-02)


### Bug Fixes

* bare vX.Y.Z release tags and release-please-action v5 (closes [#54](https://github.com/chrisjwalk/zwift-log-parser/issues/54)) ([#55](https://github.com/chrisjwalk/zwift-log-parser/issues/55)) ([0013b8e](https://github.com/chrisjwalk/zwift-log-parser/commit/0013b8ea9e56d6d406316bd3e014d8112b90d3f2))

## [0.4.0](https://github.com/chrisjwalk/zwift-log-parser/compare/zwift-log-parser-v0.3.0...zwift-log-parser-v0.4.0) (2026-12-02)


### Features

* add GitHub Pages landing site ([#36](https://github.com/chrisjwalk/zwift-log-parser/issues/36)) ([6e83604](https://github.com/chrisjwalk/zwift-log-parser/commit/6e83604cdfc892ead76260d8dd0544f601279235))
* add TrainerDX comparison table to the landing page (closes [#41](https://github.com/chrisjwalk/zwift-log-parser/issues/41)) ([#45](https://github.com/chrisjwalk/zwift-log-parser/issues/45)) ([61055e7](https://github.com/chrisjwalk/zwift-log-parser/commit/61055e7c0e6171276acc8e19b460217ace8d3a26))
* allow releasing from the GitHub UI (workflow_dispatch) ([#26](https://github.com/chrisjwalk/zwift-log-parser/issues/26)) ([0cb14e2](https://github.com/chrisjwalk/zwift-log-parser/commit/0cb14e26990d1d923ac01ad9f34863d7088e967c))
* automate releases with release-please ([#52](https://github.com/chrisjwalk/zwift-log-parser/issues/52)) ([e691cc8](https://github.com/chrisjwalk/zwift-log-parser/commit/e691cc88d3cdf89a535bd4e8383dac939ff0aa39))
* migrate to Bun runtime + React Ink CLI ([dbcc1e6](https://github.com/chrisjwalk/zwift-log-parser/commit/dbcc1e67452c63de93d3b6f7f42f1dc1a0d36923))
* migrate to Bun runtime + React Ink CLI ([4c87d15](https://github.com/chrisjwalk/zwift-log-parser/commit/4c87d150768abeb4f5b8d2346837862545d80c82))
* publish installable tarball via GitHub Releases (closes [#19](https://github.com/chrisjwalk/zwift-log-parser/issues/19)) ([#20](https://github.com/chrisjwalk/zwift-log-parser/issues/20)) ([91698d5](https://github.com/chrisjwalk/zwift-log-parser/commit/91698d51268053b84d3f145251e712d593ace4c9))
* publish to npm on release when NPM_TOKEN secret is present ([#22](https://github.com/chrisjwalk/zwift-log-parser/issues/22)) ([52422b5](https://github.com/chrisjwalk/zwift-log-parser/commit/52422b513d9d51105fd548a8a72e5f424229159e))
* ship standalone executables in GitHub Releases (closes [#37](https://github.com/chrisjwalk/zwift-log-parser/issues/37)) ([#42](https://github.com/chrisjwalk/zwift-log-parser/issues/42)) ([b9785eb](https://github.com/chrisjwalk/zwift-log-parser/commit/b9785eb60917696588e980eecf87bf60887652a7))
* switch npm publish to trusted publishing (OIDC), drop NPM_TOKEN ([#48](https://github.com/chrisjwalk/zwift-log-parser/issues/48)) ([07da103](https://github.com/chrisjwalk/zwift-log-parser/commit/07da1038da688987e28fdb8c79dd70263da91de0))


### Bug Fixes

* address Dependabot and CodeQL security alerts ([#7](https://github.com/chrisjwalk/zwift-log-parser/issues/7)) ([6b4ddda](https://github.com/chrisjwalk/zwift-log-parser/commit/6b4ddda400a86e56a5dfa9a1fdb4d4eb3efe06ca))
* make tests compatible with bun test runner ([7de0798](https://github.com/chrisjwalk/zwift-log-parser/commit/7de0798bfd5b603d49c21a1b3fc0c919ae6ee614))
* remove Nx ESLint rules and resolve all lint warnings ([e38dc3a](https://github.com/chrisjwalk/zwift-log-parser/commit/e38dc3a77d7f7e7bc2e91d3349624ace2785baa8))
* remove secrets context from step if condition in release workflow (closes [#23](https://github.com/chrisjwalk/zwift-log-parser/issues/23)) ([#24](https://github.com/chrisjwalk/zwift-log-parser/issues/24)) ([45ce0a3](https://github.com/chrisjwalk/zwift-log-parser/commit/45ce0a3eeb52c3ab5e79c259cb51b5c0dbfcfe75))
* restore FPS-per-world grouping ([9509ee9](https://github.com/chrisjwalk/zwift-log-parser/commit/9509ee930b5a72c2945bd000e482b3a98db2b0c9))
* rewrite parseDevices without regex to clear CodeQL ReDoS alert [#13](https://github.com/chrisjwalk/zwift-log-parser/issues/13) ([#32](https://github.com/chrisjwalk/zwift-log-parser/issues/32)) ([498bd88](https://github.com/chrisjwalk/zwift-log-parser/commit/498bd88ede50799fbb958529857416f2af3b6c1b))
* write npm registry auth to .npmrc before publishing (closes [#27](https://github.com/chrisjwalk/zwift-log-parser/issues/27)) ([#28](https://github.com/chrisjwalk/zwift-log-parser/issues/28)) ([94e3b71](https://github.com/chrisjwalk/zwift-log-parser/commit/94e3b71f60241ca53370ebcda2241abcc63edcdc))
