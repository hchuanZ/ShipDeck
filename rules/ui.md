# ShipDeck 界面规范

ShipDeck 是给开发者操作和排查发布的工作台。视觉方向参考 [shadcn/ui 首页](https://ui.shadcn.com/) 的黑白灰、细边线和留白。主操作使用近黑色胶囊按钮，导航选中态使用浅灰色。科技感来自清晰的对齐、可扫描的状态和准确的技术信息。交互以短暂的颜色过渡、焦点反馈和必要的加载提示为主。

## 布局与视觉

- 当前以 PC 浏览器为设计和验收范围。延用 [工作台布局](../apps/web/src/components/layout/workspace-layout.tsx) 的侧栏和主内容区，侧栏固定在视口内，页面滚动时只有内容区移动。页面开头放名称、必要上下文和一个主要操作。
- 大区域使用白色表面、浅灰底色和细边线区分。独立面板复用 `rounded-panel` 与 `shadow-panel` 的柔和边角和轻微阴影。采用 4px 间距节奏，页面主要使用 16、24、32px 的间距。
- 主题以 [theme.css](../apps/web/src/styles/theme.css) 为准。普通文字用 `foreground`，辅助文字用 `muted-foreground`，主要操作用 `primary`。页面通过语义类复用颜色、圆角和表面，同类设计的调整集中在主题中。
- 中文操作文案短而具体，代码、端口、时间和版本使用等宽字体。状态标签采用中性底色，成功、失败和等待用小圆点配合明确的文字区分。

## 前端组件使用规则

- `apps/web` 的页面和业务组件必须使用 [项目共享的 shadcn/ui 组件](../apps/web/src/components/ui/) 构建可见控件。按钮、输入框、下拉、复选框、弹窗、菜单和提示统一沿用 Base Nova、Lucide 和主题变量。业务页面通过组合共享组件构建界面。 [组件配置](../apps/web/components.json)
- 缺少组件时，从 shadcn/ui 的 Base UI 版本引入，并集中放在 `apps/web/src/components/ui/`。已有组件需要尺寸或状态差异时，扩展共享变体。管理台单选下拉使用共享的 [Select 组件](../apps/web/src/components/ui/select.tsx)，菜单、高亮和选中标记均沿用主题。
- 页面使用主题化的对话框、反馈和字段错误提示，替代原生下拉浮层、`alert()`、`confirm()`、`prompt()` 和表单校验气泡。实现共享组件时可以使用原生 HTML 保留可访问性和表单语义。文件选择等必须由浏览器或操作系统提供的交互，通过主题化入口触发。标题、链接、列表等语义 HTML 可正常使用。
- 账号、项目、资源等管理列表以共享 [Table 组件](../apps/web/src/components/ui/table.tsx) 为主。页面标题区放新增按钮，表格末列放行操作，新增和编辑使用共享 [Dialog 组件](../apps/web/src/components/ui/dialog.tsx)。保存成功后返回原列表并刷新数据，失败在弹窗内保留表单值和错误提示。窄屏可在表格范围内横向滚动。列表每页 20 条，表格下方使用共享 [Pagination 组件](../apps/web/src/components/ui/pagination.tsx) 显示总数和翻页；读取失败时用共享的 [LoadError](../apps/web/src/features/delivery/delivery-ui.tsx) 提示并提供「重新加载」。
- 删除等需要确认的操作使用主题化的确认弹窗（共享的 [ConfirmDialog 与 RemoveDialog](../apps/web/src/features/delivery/delivery-ui.tsx)），文案说明影响后再执行。受业务规则限制时保留入口并禁用，同时给出原因。仅管理员可用的操作按角色渲染，后端同步校验。
- 详情页统一使用 [PageBack](../apps/web/src/components/layout/page-back.tsx)，文案写明返回目的地。由列表或关联详情进入时回到原入口，直接打开详情链接时可返回上一级。列表页码、发布筛选和项目页签放在 URL 中，便于返回、刷新和分享。

## 组件状态与反馈

- 列表、表单和控制台页面提供与业务有关的加载、空、错误和成功反馈。保留键盘焦点提示和屏幕阅读器可读的状态文本。动效遵循 `prefers-reduced-motion`。
- 表单把校验错误放在对应字段下方，通过 `aria-invalid` 与 `aria-describedby` 关联提示。提交时聚焦第一个出错字段，以页面内反馈统一替代浏览器的校验气泡。
- [服务状态页](../apps/web/src/features/system-status/status-page.tsx) 是当前的可运行参照。新页面沿用它的标题区、操作区、表面层级与状态提示，再根据任务增加导航、表格或详情区。
- [登录页](../apps/web/src/features/auth/login-page.tsx) 可使用独立的品牌主视觉。桌面端使用黑白建筑摄影和白色表单的双栏布局，窄屏优先显示品牌与表单。账号和密码输入兼容键盘、粘贴和密码管理器。

## 验收

修改界面前先读本规范和参照页面。交付时按 `ui-ux-pro-max` 的审查要点检查 PC 布局、文字对比度、键盘焦点、鼠标操作、状态反馈和深层页面刷新。检查控件展开、提交失败和确认操作所显示的浮层与提示是否统一使用项目主题。新增通用颜色、组件变体或布局约定时，同步更新主题、共享组件与本规范。
