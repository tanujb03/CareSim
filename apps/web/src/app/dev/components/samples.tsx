'use client';
import {
  BanIcon,
  Bars,
  BodyCue,
  BottomNavigation,
  Button,
  Calendar,
  CameraLight,
  Checkbox,
  CheckIcon,
  CircleHelpIcon,
  ClipboardListIcon,
  ClockIcon,
  type Control,
  CopilotBar,
  CopilotPanel,
  CopilotPerch,
  CopilotSparrow,
  DatePicker,
  DebriefPoint,
  DemoLabel,
  Dialog,
  Door,
  DoorOpenIcon,
  Empty,
  EyeIcon,
  Finding,
  FlagIcon,
  Flower2Icon,
  Garland,
  HouseIcon,
  InboxIcon,
  type Listening,
  MapFrame,
  MapIcon,
  Menu,
  NoBetterPath,
  Notice,
  PathNotTaken,
  PencilIcon,
  PickOne,
  PinField,
  type Place,
  Search,
  SelectField,
  Sheet,
  SideNavigation,
  SmartphoneIcon,
  SpokenLine,
  StageNode,
  Switch,
  Table,
  Tabs,
  Tag,
  Talk,
  TextField,
  TriangleAlertIcon,
  UserRoundIcon,
  UsersIcon,
  useToast,
  Waiting,
  WifiOffIcon,
  YourWords,
} from '@caresim/ui';
import { type ComponentType, type ReactNode, useState } from 'react';
import { useLocale } from 'use-intl';
import type { Sample } from './examples.tsx';

const c = (id: string, risk: Control['risk'] = 'safe'): Control => ({ id, risk, describe: 'An example' });
const nothing = () => {};
/** A place on the example map. */
const at = (steps: number) => `calc(var(--space-1) * ${steps})`;

function Keep<T>({ start, children }: { start: T; children: (value: T, set: (v: T) => void) => ReactNode }) {
  const [value, set] = useState(start);
  return children(value, set);
}
const Row = ({ children }: { children: ReactNode }) => (
  <div className="flex flex-wrap items-center gap-4">{children}</div>
);

const talkControls = { talk: c('talk'), type: c('type'), pause: c('pause', 'change') };
const talk = (start: Listening, off?: string) => (
  <Keep start={start}>
    {(listening, set) => (
      <Talk
        controls={talkControls}
        listening={listening}
        onListening={set}
        loudness={() => 1}
        onType={nothing}
        onBreak={() => set('off')}
        talkOffWhy={off}
      />
    )}
  </Keep>
);

export const PRESSING: Sample[] = [
  [
    'Button',
    <div key="a" className="grid gap-4">
      <Row>
        <Button control={c('a')} label="Start practice" />
        <Button control={c('b')} label="Listen again" kind="paper" />
        <Button control={c('c')} label="See the whole conversation" kind="text" />
        <Button control={c('d')} label="Send" disabledWhy="Nothing is written yet" />
        <span className="small soft">Nothing is written yet</span>
      </Row>
      <Row>
        <Button control={c('e', 'critical')} label="Delete this attempt" kind="final" />
        <span className="work flex flex-wrap items-center gap-3">
          <Button control={c('f')} label="Open review" />
          <Button control={c('g')} label="Return to author" kind="paper" />
        </span>
        <span lang="hi">
          <Button control={c('h')} label="अभ्यास शुरू करें" />
        </span>
      </Row>
    </div>,
  ],
  [
    'Button on the dado',
    <div key="a" className="dado p-4">
      <Row>
        <Button control={c('a')} label="Start practice" kind="chalk" />
        <Button control={c('b')} label="Type" kind="paper" />
        <Button control={c('c')} label="Speak instead" kind="text" />
        <Button control={c('d')} label="Send" kind="chalk" disabledWhy="Nothing is written yet" />
        <span className="small soft">Nothing is written yet</span>
      </Row>
    </div>,
  ],
  ['Button, guided', <Button key="a" control={c('a')} label="Publish this scenario" guided />],
  ['Talk, at rest', talk('off')],
  ['Talk, held', talk('held')],
  ['Talk, pressed once', talk('on')],
  ['Talk, no microphone', talk('off', 'No microphone')],
];

const text = (label: string, start: string, more: { help?: string; wrong?: string; rows?: number } = {}) => (
  <Keep start={start}>
    {(value, set) => <TextField control={c(label)} label={label} value={value} onChange={set} {...more} />}
  </Keep>
);
const pin = (start: string, wrong?: string) => (
  <Keep start={start}>
    {(value, set) => <PinField control={c('pin')} label="PIN" value={value} onChange={set} wrong={wrong} />}
  </Keep>
);
const on = (Part: typeof Switch, label: string, start: boolean, disabledWhy?: string) => (
  <Keep start={start}>
    {(value, set) => <Part control={c(label)} label={label} on={value} onChange={set} disabledWhy={disabledWhy} />}
  </Keep>
);
const languages = ['English', 'हिन्दी', 'Hinglish', 'मराठी'].map((label) => ({ value: label, label }));

export const ENTERING: Sample[] = [
  [
    'Field',
    <div key="a" className="grid gap-6 md:grid-cols-2">
      {text('Your ID', 'PUNE-0142', { help: 'On the card from your centre' })}
      {text('Due date', '12 December', { wrong: 'That day has passed. Choose today or later.' })}
      {pin('482')}
      {pin('482190', 'That PIN is not right. Try again.')}
      <Keep start="मराठी">
        {(value, set) => (
          <SelectField control={c('l')} label="Language" options={languages} value={value} onChange={set} />
        )}
      </Keep>
      {text('What do you say?', 'Achha. Main thodi der yahan baith jaun?', { rows: 3 })}
    </div>,
  ],
  [
    'Field, on a working screen',
    <div key="a" className="work grid gap-6 md:grid-cols-2">
      {text('Batch name', 'Batch 3, morning')}
      {text('Due', '12 December', { wrong: 'That day has passed. Choose today or later.' })}
    </div>,
  ],
  [
    'Choice',
    <div key="a" className="grid gap-4 md:grid-cols-2">
      <Keep start="guided">
        {(value, set) => (
          <PickOne
            control={c('how')}
            label="How will they practise?"
            options={[
              { value: 'guided', label: 'Guided', note: 'Hints, any number of tries' },
              { value: 'independent', label: 'Independent', note: 'No hints, 3 tries' },
              { value: 'off', label: 'In Marathi', disabledWhy: 'Not approved for this scenario' },
            ]}
            value={value}
            onChange={set}
          />
        )}
      </Keep>
      <div>
        {on(Checkbox, 'Hindi', true)}
        {on(Checkbox, 'Marathi', false)}
        {on(Switch, 'Send by itself after I speak', true)}
        {on(Switch, 'Show hints', false)}
        {on(Switch, 'Camera', false, 'Your centre has turned this off')}
      </div>
    </div>,
  ],
];

const heard = [
  { text: 'Dadaji, kya main aapke' },
  { text: 'paas baith', others: ['paas bait', 'pass baith'] },
  { text: 'sakti hoon?' },
];
const yours = (corrected: boolean, sending: boolean) => (
  <YourWords
    words={heard}
    lang="hi-Latn"
    controls={{ word: c('word'), fix: c('fix'), hold: c('hold') }}
    corrected={corrected}
    onSwap={nothing}
    onFix={nothing}
    {...(sending && { sendingIn: 1.5 })}
  />
);

export const SPEAKING: Sample[] = [
  [
    'SpokenLine',
    <div key="a" className="grid gap-12 pt-4">
      <SpokenLine who="Mr. Joshi" words="नहीं, नहीं। मुझे नहीं नहाना।" lang="hi" turn={0} />
      <SpokenLine who="Mr. Joshi" words="तिथली फरशी… ओली असते." lang="mr" turn={1} />
      <SpokenLine who="Mr. Joshi" words="Hmm. Baitho." lang="hi-Latn" />
    </div>,
  ],
  [
    'BodyCue',
    <div key="a" className="grid gap-3">
      <BodyCue>He looks up. His hands loosen on the towel.</BodyCue>
      <BodyCue>He glances at the bathroom door and goes quiet.</BodyCue>
    </div>,
  ],
  ['YourWords', yours(false, true)],
  ['YourWords, corrected once', yours(true, true)],
  [
    'Letters, Marathi',
    <div key="a" lang="mr" className="grid gap-3">
      {['sign', 'title', 'heading', 'body', 'label', 'work', 'small', 'spoken', 'quote', 'hint'].map((style) => (
        <p key={style} className={style}>
          तिथली फरशी ओली असते.
        </p>
      ))}
    </div>,
  ],
];

const yoursFlowers = ['half', 'droop', 'bloom', 'half', 'droop'] as const;
const betterFlowers = ['half', 'droop', 'bloom', 'half', 'bloom'] as const;
const point = (reviewed?: string) => (
  <DebriefPoint
    title="You gave an order"
    said={{ words: 'Uthiye, nahane chalna hai.', lang: 'hi-Latn' }}
    better={{ words: 'Dadaji, kya hum thodi der mein nahane chalein?', lang: 'hi-Latn' }}
    why="His hands closed on the towel. Asking first lets him decide, and he had just begun to look at you."
    controls={{ again: c('again'), disagree: c('disagree') }}
    onAgain={nothing}
    onDisagree={nothing}
    {...(reviewed && { reviewed })}
  />
);

export const PROGRESS: Sample[] = [
  [
    'Garland',
    <Keep key="a" start={5}>
      {(open, set) => (
        <Garland
          label="Your conversation"
          flowers={['half', 'droop', 'bloom', 'half', 'droop', 'bloom', 'knot', 'half']}
          control={c('turn')}
          open={open}
          onOpen={set}
        />
      )}
    </Keep>,
  ],
  [
    'Garland, long',
    <Garland
      key="a"
      label="A long conversation"
      flowers={Array.from({ length: 24 }, (_, i) => (['half', 'bloom', 'droop'] as const)[i % 3] ?? 'half')}
      control={c('long')}
      onOpen={nothing}
    />,
  ],
  [
    'PathNotTaken',
    <PathNotTaken
      key="a"
      yours={[...yoursFlowers]}
      better={[...betterFlowers]}
      betterLabel="If you had asked permission"
      sentence="Trust fell from 4 to 2. If you had asked permission, it would have risen to 5."
      turn={5}
      controls={{ yours: c('yours'), better: c('better') }}
      onOpen={nothing}
    />,
  ],
  ['PathNotTaken, nothing better', <NoBetterPath key="a" />],
  ['DebriefPoint', point()],
  ['DebriefPoint, reviewed', point('Reviewed by Kavita')],
  [
    'Door',
    <div key="a" className="grid gap-8 md:grid-cols-2">
      <Door
        control={c('door')}
        title="Mr. Joshi doesn’t want a bath"
        note="Guided. Due Friday."
        goIn="Go in"
        href="#Door"
      />
      <Door control={c('shut')} title="The extra tablet" note="Opens after you finish Mr. Joshi’s visit." />
    </div>,
  ],
];

const visits = [
  { who: 'Asha Pawar', visit: 'Mr. Joshi doesn’t want a bath', why: 'Safety concern', wait: '2 days' },
  { who: 'Imran Shaikh', visit: 'The extra tablet', why: 'Disagrees with 1 point', wait: '1 day' },
  { who: 'Sunita Rao', visit: 'Mr. Joshi doesn’t want a bath', why: 'AI was unsure', wait: '5 h' },
  { who: 'Kiran Jadhav', visit: 'A fall in the kitchen', why: 'Oldest', wait: '3 h' },
];
const reasons: Record<string, [ComponentType, 'plain' | 'soft' | 'safety']> = {
  'Safety concern': [TriangleAlertIcon, 'safety'],
  'Disagrees with 1 point': [FlagIcon, 'plain'],
  'AI was unsure': [CircleHelpIcon, 'soft'],
  Oldest: [ClockIcon, 'soft'],
};
const Why = ({ why }: { why: string }) => {
  const [icon, tone] = reasons[why] ?? [ClockIcon, 'soft'];
  return (
    <Tag icon={icon} tone={tone}>
      {why}
    </Tag>
  );
};
const place = (label: string, icon: ComponentType, more: Partial<Place> = {}): Place => ({
  control: c(label),
  label,
  icon,
  href: '#Working',
  ...more,
});

export const WORKING: Sample[] = [
  [
    'Table',
    <Table
      key="a"
      label="To review"
      rows={visits}
      rowId={(r) => r.who}
      rowName={(r) => r.who}
      control={c('visit')}
      onOpen={nothing}
      columns={[
        { id: 'who', title: 'Trainee', cell: (r) => r.who, phone: 'name' },
        { id: 'visit', title: 'Visit', cell: (r) => r.visit, phone: 'visit' },
        { id: 'why', title: 'Needs you because', cell: (r) => <Why why={r.why} />, phone: 'reason' },
        { id: 'wait', title: 'Waiting', cell: (r) => r.wait, number: true, phone: 'time' },
      ]}
    />,
  ],
  [
    'Tag',
    <Row key="a">
      <Tag icon={TriangleAlertIcon} tone="safety">
        Safety concern
      </Tag>
      <Tag icon={CheckIcon}>Reviewed</Tag>
      <Tag icon={PencilIcon} tone="soft">
        Draft
      </Tag>
      <Tag icon={EyeIcon}>In review</Tag>
      <Tag icon={ClockIcon} tone="soft">
        Late by 2 days
      </Tag>
      <Tag icon={BanIcon}>Suspended</Tag>
    </Row>,
  ],
  [
    'Navigation, laptop',
    <SideNavigation
      key="a"
      brand="CareSim"
      who="Kavita Deshmukh"
      places={[
        place('To review', InboxIcon, { current: true, count: 12 }),
        place('Assignments', ClipboardListIcon),
        place('Scenarios', MapIcon),
        place('Batches', UsersIcon),
      ]}
      perch={<CopilotPerch control={c('copilot')} at="side" onOpen={nothing} />}
    />,
  ],
  [
    'Navigation, phone',
    <div key="a" className="pt-18 max-w-full">
      <BottomNavigation
        places={[
          place('Visits', DoorOpenIcon, { current: true }),
          place('Practise', HouseIcon),
          place('Garlands', Flower2Icon),
          place('Me', UserRoundIcon),
        ]}
        perch={<CopilotPerch control={c('copilot2')} at="bar" onOpen={nothing} />}
      />
    </div>,
  ],
  [
    'Tabs',
    <Keep key="a" start="Waiting">
      {(value, set) => (
        <Tabs
          label="Which visits"
          tabs={['Waiting', 'Reviewed', 'Everything'].map((label) => ({ id: label, label, control: c(label) }))}
          value={value}
          onChange={set}
        >
          <p className="pt-3">{value}</p>
        </Tabs>
      )}
    </Keep>,
  ],
  [
    'StageNode, on the map',
    <div key="a" className="overflow-x-auto">
      <MapFrame
        label="Map of the scenario"
        lines={[
          {
            id: 'a',
            d: 'M236 80 H368',
            selected: true,
            label: { words: 'asks permission', left: at(76), top: at(20) },
          },
          { id: 'b', d: 'M130 118 C130 170 220 250 368 250' },
        ]}
      >
        <Stage x={at(6)} y={at(12)} title="Refusing" note="Towel held to his chest" />
        <Stage x={at(92)} y={at(12)} title="Listening" note="Unlocks: fear of falling" selected />
        <Stage x={at(92)} y={at(54)} title="Angry" note="Nothing leads out of here" wrong />
        <Stage x={at(6)} y={at(95)} title="Agreed" note="Main ending" ending />
      </MapFrame>
    </div>,
  ],
  [
    'Finding',
    <div key="a">
      <Finding
        title="One polite phrase wins the visit"
        steps={['asks permission', 'asks permission', '… 6 more']}
        code="CHK-17"
        control={c('details1')}
        action={{ control: c('watch'), label: 'Watch it happen' }}
      >
        Asking permission 8 times takes trust to 10.
      </Finding>
      <Finding
        title="This rule never runs"
        warning
        code="CHK-04"
        control={c('details2')}
        action={{ control: c('rule'), label: 'Go to the rule' }}
      >
        “Offers tea” needs trust of 11. Trust stops at 10.
      </Finding>
    </div>,
  ],
];

function Stage(props: {
  x: string;
  y: string;
  title: string;
  note: string;
  selected?: boolean;
  wrong?: boolean;
  ending?: boolean;
}) {
  const { x, y, ...stage } = props;
  return (
    <div className="absolute" style={{ left: x, top: y }}>
      <StageNode control={c(stage.title)} onSelect={nothing} {...stage} />
    </div>
  );
}

export const COPILOT: Sample[] = [
  [
    'Copilot, panel',
    <div key="a" className="pt-4">
      <CopilotPanel
        controls={{ shrink: c('shrink'), close: c('close'), message: c('message'), talk: c('talk2') }}
        asked="Give Batch 3 the bath visit in Marathi, due Friday"
        steps={[
          { state: 'done', text: 'Opened Assignments' },
          { state: 'done', text: 'Chose “Mr. Joshi doesn’t want a bath”' },
          { state: 'now', text: 'Setting the due date to Friday 25 December' },
          { state: 'later', text: 'Show you before opening it to trainees' },
        ]}
        listening="off"
        loudness={() => 1}
        onListening={nothing}
        onSend={nothing}
        onShrink={nothing}
        onClose={nothing}
      />
    </div>,
  ],
  [
    'Copilot, listening',
    <CopilotPanel
      key="a"
      controls={{ shrink: c('shrink2'), close: c('close2'), message: c('message2'), talk: c('talk3') }}
      steps={[]}
      listening="held"
      loudness={() => 1}
      onListening={nothing}
      onSend={nothing}
      onShrink={nothing}
      onClose={nothing}
    />,
  ],
  [
    'Copilot, away',
    <CopilotPanel
      key="a"
      controls={{ shrink: c('shrink3'), close: c('close3'), message: c('message3'), talk: c('talk4') }}
      steps={[]}
      awayWhy="I’m away while your independent visit is open"
      listening="off"
      loudness={() => 0}
      onListening={nothing}
      onSend={nothing}
      onShrink={nothing}
      onClose={nothing}
    />,
  ],
  [
    'Copilot, shrunk',
    <CopilotBar
      key="a"
      controls={{ stop: c('stop'), open: c('open') }}
      step="Finding who has not practised this week"
      onStop={nothing}
      onOpen={nothing}
    />,
  ],
  [
    'Copilot, at rest and asleep',
    <div key="a" className="grid gap-4 pt-18 md:grid-cols-2">
      <div className="dado tab-bar">
        <CopilotPerch control={c('rest')} at="bar" onOpen={nothing} />
      </div>
      <div className="dado tab-bar max-md:mt-18">
        <CopilotPerch
          control={c('sleep')}
          at="bar"
          asleepWhy="I’m away while your independent visit is open"
          onOpen={nothing}
        />
      </div>
    </div>,
  ],
  [
    'CopilotSparrow',
    <div key="a" className="relative pt-18">
      <Row>
        <span className="relative">
          <Button control={c('publish', 'critical')} label="Publish this scenario" guided />
          <CopilotSparrow at={{ x: 160, y: 0 }} act="look" />
        </span>
        <span className="body">Everything is ready. Please press this yourself.</span>
      </Row>
    </div>,
  ],
  ['CopilotSparrow, flying', <Flight key="a" />],
];

function Flight() {
  const [x, setX] = useState(60);
  return (
    <div className="relative pt-18">
      <CopilotSparrow at={{ x, y: 72 }} act="tap" />
      <Row>
        <Button control={c('left')} kind="paper" label="Fly left" onClick={() => setX(60)} />
        <Button control={c('right')} kind="paper" label="Fly right" onClick={() => setX(260)} />
      </Row>
    </div>
  );
}

function ToastExample() {
  const toast = useToast();
  return (
    <Button
      control={c('toast')}
      kind="paper"
      label="Show a toast"
      onClick={() =>
        toast({
          text: 'Published. Trainers can assign it now.',
          action: { control: c('see'), label: 'See it', onClick: nothing },
        })
      }
    />
  );
}

export const TELLING: Sample[] = [
  [
    'Notice',
    <div key="a" className="grid gap-4">
      <Notice
        title="This is a practice tool and cannot help."
        safety
        action={{ control: c('call'), label: 'Call 112', kind: 'final' }}
      >
        If someone is in danger, call 112.
      </Notice>
      <Notice title="You are offline." icon={WifiOffIcon}>
        Your words are safe on this phone. They will be sent when you are back.
      </Notice>
      <Notice
        title="You continued on another device."
        icon={SmartphoneIcon}
        action={{ control: c('here'), label: 'Continue here' }}
      >
        To come back here, enter your PIN again.
      </Notice>
      <DemoLabel />
    </div>,
  ],
  [
    'Dialog',
    <Dialog
      key="a"
      opener={{ control: c('open2'), label: 'Publish…', kind: 'paper' }}
      title="Publish “Mr. Joshi doesn’t want a bath”?"
      confirm={{ control: c('publish2', 'critical'), label: 'Publish' }}
      keep={{ control: c('keep'), label: 'Keep as approved' }}
    >
      Trainers can assign it from now on. This version can never be changed, only replaced by a new one.
    </Dialog>,
  ],
  ['Toast', <ToastExample key="a" />],
  [
    'Waiting',
    <div key="a" className="grid gap-4">
      <Waiting what="Mr. Joshi’s house is waking up." howLong="About a minute." />
      <Waiting what="Reading the visits." work />
    </div>,
  ],
  [
    'Empty',
    <div key="a" className="grid gap-8 md:grid-cols-3">
      <Empty object="stool" title="Nobody to visit yet">
        Your trainer’s next visit will appear here as a door.
      </Empty>
      <Empty object="book" title="No garlands yet">
        Each visit you finish hangs here.
      </Empty>
      <Empty object="radio" title="We lost the signal">
        Check your connection, then try again.
      </Empty>
      <div className="work">
        <Empty action={{ control: c('set'), label: 'Set a visit' }}>Visits you set for a batch are listed here.</Empty>
      </div>
    </div>,
  ],
];

function Due({ part: Part }: { part: typeof Calendar | typeof DatePicker }) {
  const locale = useLocale();
  return (
    <Keep start="2026-12-25">
      {(value, set) => (
        <Part
          label="Due"
          control={c('due', 'change')}
          value={value}
          onChange={set}
          earliest="2026-12-23"
          locale={locale}
        />
      )}
    </Keep>
  );
}

export const PAGES: Sample[] = [
  ['Date picker', <Due key="a" part={DatePicker} />],
  ['Calendar', <Due key="a" part={Calendar} />],
  [
    'Search',
    <Keep key="a" start="">
      {(value, set) => (
        <Search
          control={c('search')}
          label="Search people"
          placeholder="Name, ID or email"
          value={value}
          onChange={set}
        />
      )}
    </Keep>,
  ],
  [
    'Menu',
    <Menu
      key="a"
      label="For Kavita Deshmukh"
      items={[
        { control: c('role', 'critical'), label: 'Change what she does', onChoose: nothing },
        { control: c('code'), label: 'New sign-in code', onChoose: nothing },
        { control: c('remove', 'critical'), label: 'Remove, and hand over her work', onChoose: nothing, final: true },
      ]}
    >
      <Button control={c('more')} kind="paper" label="More for Kavita" />
    </Menu>,
  ],
  [
    'Sheet',
    <Keep key="a" start={false}>
      {(open, set) => (
        <>
          <Button control={c('break')} kind="paper" label="Open a sheet" onClick={() => set(true)} />
          <Sheet open={open} onClose={() => set(false)} title="Take your time">
            <p>Mr. Joshi will be here. Nothing is lost, and nobody is told that you stopped.</p>
            <Button control={c('back')} label="Go back to him" onClick={() => set(false)} />
            <Button control={c('stop2')} label="Stop for today" kind="paper" onClick={() => set(false)} />
          </Sheet>
        </>
      )}
    </Keep>,
  ],
  [
    'Bars',
    <Bars
      key="a"
      bars={[
        { name: 'Finds out why he refuses', reviewed: 11, aiOnly: 3, total: 25 },
        { name: 'Knows when to call for help', reviewed: 7, aiOnly: 2, total: 25 },
        { name: 'Asks before acting', reviewed: 3, aiOnly: 2, total: 25 },
      ]}
    />,
  ],
  ['Camera light', <CameraLight key="a" />],
];
