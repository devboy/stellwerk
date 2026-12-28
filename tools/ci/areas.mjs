// What a change has to be checked with, by the part of the repository it is in. This list is the only place that says
// so. The first line that fits a path counts, and a path that no line fits runs everything. The content check and the
// tests in this folder run for every change and are not listed.
//
// A check is one of: `types`, `format`, `sounds`, `go`; a part of the app as built (`server`, `desk`, `pointer`,
// `agent`, `page`); or `test:<folder or file>` for the tests found there. `pictures` is no job of ci.yml: it marks what
// can change how something is drawn, which the Pictures workflow asks drawn.mjs about after a merge. `published` is none
// either: it says that the published page changes, so that a run that publishes builds and tries it.

/** What runs the app as built. */
export const APP = ['server', 'desk', 'pointer', 'agent', 'page'];
const CODE = ['types', 'format'];
const UNIT_TESTS = ['test:web/src', 'test:web/bridge', 'test:web/tools', 'test:web/walk', 'test:tools'];
const UNDRAWN = [...CODE, 'sounds', 'go', ...APP, ...UNIT_TESTS];
export const EVERYTHING = [...UNDRAWN, 'pictures'];

/** The app in the browser: the other parts that import it are tested with it. */
const WEB_APP = [
  ...CODE,
  'sounds',
  'test:web/src',
  'test:web/bridge',
  'test:web/tools',
  'test:tools/faceplates',
  ...APP,
  'pictures',
];
/** The Go program and the browser's core: the web tests start it and read what it generates and its cases. */
const GO = ['go', 'types', 'test:web/src', ...APP, 'pictures'];

/**
 * A module or a device, the drawing of its face and the lists that index them: read and judged by the parser's tests.
 * This holds only for a change of nothing else (select.mjs); the app with all of them is tried every night.
 */
export const DEFINITIONS = ['definitions', 'published', 'pictures'];

/** [what it is, which paths, what a change to one of them runs] */
export const AREAS = [
  [
    'module and device definitions',
    /^data\/(library\/(?!cases\/)[^/]+\/[^/]+\/module|gear\/[^/]+\/[^/]+\/gear|library\/(shared-names|makers))\.json$|^tools\/faceplates\/(modules|gear)\/[^/]+\.json$|^internal\/library\/earlier\.json$/,
    DEFINITIONS,
  ],
  // Data and public files are built into the program and the page, whatever their ending.
  ['library, gear and examples', /^data\//, EVERYTHING],
  ['files the page serves', /^web\/public\//, WEB_APP],

  ['documentation and licence', /\.md$|^docs\/|^LICENSE$/, []],
  ['issue templates', /^\.github\/ISSUE_TEMPLATE\//, []],
  ['tests of the picture tools', /^web\/tools\/pictures\/.*\.test\.ts$/, [...CODE, 'test:web/tools', 'test:web/walk']],
  ['how pictures are taken', /^\.github\/workflows\/pictures\.yml$/, EVERYTHING],
  ['CI, the choice of its jobs and releasing', /^(\.github|tools\/ci|tools\/release)\//, UNDRAWN],
  ['tests of the faces tool', /^tools\/faceplates\/.*\.test\.mjs$/, ['format', 'test:tools/faceplates']],

  ['code generated from Go', /^web\/src\/generated\//, [...WEB_APP, 'go']],
  ['cases Go and the web tests share', /^(cmd|internal)\/.*\/testdata\//, ['go', 'test:web/src']],
  ['Go tests', /^(cmd|internal)\/.*_test\.go$/, ['go']],
  ['Go code', /^(cmd|internal)\/|^go\.(mod|sum)$/, GO],

  ['tests of the agent bridge', /^web\/bridge\/.*\.test\.ts$/, [...CODE, 'test:web/bridge']],
  ['agent bridge', /^web\/bridge\//, [...CODE, 'test:web/bridge', 'agent']],
  ['nightly walks', /^web\/walk\//, [...CODE, 'test:web/walk']],

  ['tests with the pointer', /^web\/smoke\/pointer\//, [...CODE, 'pointer']],
  ['cables on the desk, in the browser', /^web\/smoke\/deskCables\.smoke\.ts$/, [...CODE, 'desk']],
  ['agent, in the browser', /^web\/smoke\/agent\.smoke\.ts$/, [...CODE, 'agent']],
  [
    'the page, in the browser',
    /^web\/smoke\/(browserMode|firstLook|mainPaths|newVisitor|phone)\.smoke\.ts$/,
    [...CODE, 'page'],
  ],
  ['the server, in the browser', /^web\/smoke\/serverMode\.smoke\.ts$/, [...CODE, 'server']],
  ['the share picture, walked at night', /^web\/smoke\/sharePicture\.smoke\.ts$/, CODE],
  ['sounds', /^web\/smoke\/(sounds\.smoke\.ts|soundRender\.ts|sounds\.pcm)$/, [...CODE, 'sounds']],
  ['how the pictures open the page', /^web\/smoke\/(browser|staticSite)\.ts$/, [...UNDRAWN, 'pictures']],
  ['what the browser scenarios share', /^web\/smoke\//, [...CODE, 'sounds', ...APP, 'test:web/tools', 'test:web/walk']],

  ['web unit tests', /^web\/src\/.*\.test\.tsx?$/, [...CODE, 'test:web/src']],
  // The protocol is also what the bridge speaks and what the build's security policy names.
  ['protocol between page and bridge', /^web\/src\/agent\/wire\//, WEB_APP],
  // Only a page built to take an agent has any of this: see `OFFERED` in useAgent.tsx.
  ['agent panel', /^web\/src\/agent\//, [...CODE, 'test:web/src', 'agent', 'page']],
  ['web app', /^web\/src\/|^web\/index\.html$/, WEB_APP],

  ['pictures of pull requests', /^web\/tools\/pictures\//, [...CODE, 'test:web/tools', 'test:web/walk', 'pictures']],
  ['tests of the web tools', /^web\/tools\/.*\.test\.ts$/, [...CODE, 'test:web/tools']],

  ['content check', /^tools\/content\//, ['format', 'test:tools/content']],
  ['bringing examples up to date', /^tools\/examples\//, ['format', 'test:tools/examples']],
  ['tests of the wall', /^tools\/wall\/.*\.test\.mjs$/, ['format', 'test:tools/wall']],
  ['the wall in the browser', /^tools\/wall\/site\.smoke\.mjs$/, ['format', 'page']],
  [
    'one-off library fixes',
    /^tools\/(library-fixes|case-geometry)(\.test)?\.mjs$/,
    ['format', 'test:tools/library-fixes.test.mjs', 'test:tools/case-geometry.test.mjs'],
  ],
  // Everything else is shared: package and lock files, build and compiler settings, the Makefile, the tools that draw
  // or fetch what every build carries. It runs everything, like any path nobody has thought of.
];
