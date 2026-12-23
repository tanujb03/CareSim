import { LIMITS } from '../limits.ts';
import { Consent, Grant, Me, Session, Settings } from './account.ts';
import { Assignment, AssignmentSettings } from './assignments.ts';
import { Batch, Centre, Person } from './centres.ts';
import { text } from './common.ts';
import { CopilotRun, CopilotScreen } from './copilot.ts';
import { Debrief } from './debrief.ts';
import { Framework, Goal } from './framework.ts';
import { Signal } from './integrity.ts';
import { AuditEntry, Notification } from './platform.ts';
import { AttemptStart, AttemptSummary, AttemptView, LibraryItem, TurnInput, TurnView } from './practice.ts';
import { Evidence, QueueItem } from './review.ts';
import { CheckReport, DraftRun, Scenario, Version } from './scenario.ts';

/** The shapes of API section 3, by the names used there. "Page of X" is pageOf(X). */
export const SHAPES = {
  Text: text(LIMITS.line),
  Session,
  Me,
  Settings,
  Consent,
  Centre,
  Person,
  Batch,
  Grant,
  Framework,
  Goal,
  Scenario,
  Version,
  CheckReport,
  DraftRun,
  LibraryItem,
  AssignmentSettings,
  Assignment,
  AttemptStart,
  AttemptView,
  AttemptSummary,
  TurnInput,
  TurnView,
  Debrief,
  QueueItem,
  Evidence,
  Signal,
  CopilotScreen,
  CopilotRun,
  Notification,
  AuditEntry,
};
