import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  auth,
  db,
  formatFirestoreUserError,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import {
  type ActivityCheckinItem,
  type Conversation,
  type CreationItem,
  type ExecutionActionItem,
  type ExecutionStatus,
  FIELD_LIMITS,
  type InsightRecommendation,
  type PlanCategory,
  type PlanItem,
  type PlanStep,
  type ProgressInsightItem,
  type UserProfile,
  type WorkspaceMetricsSnapshot,
  createSafeDocId,
  timestampToMillis,
} from '../types/zynexa';

interface ZynexaContextValue {
  user: User | null;
  profile: UserProfile | null;
  authLoading: boolean;
  emailVerificationRequired: boolean;
  refreshEmailVerification: () => Promise<boolean>;
  dataLoading: boolean;
  dataError: string | null;
  retrySync: () => void;
  conversations: Conversation[];
  plans: PlanItem[];
  creations: CreationItem[];
  actions: ExecutionActionItem[];
  insights: ProgressInsightItem[];
  checkins: ActivityCheckinItem[];
  metrics: WorkspaceMetricsSnapshot;
  updateAnalyticsApproval: (approved: boolean) => Promise<void>;
  createConversation: (title: string, preview: string) => Promise<string>;
  addConversationMessage: (
    conversationId: string,
    role: 'user' | 'assistant',
    content: string,
    nextCount: number,
    updatedTitle?: string
  ) => Promise<string>;
  deleteConversation: (conversationId: string) => Promise<void>;
  createPlan: (input: {
    title: string;
    category: PlanCategory;
    summary: string;
    timeframe: string;
    steps: Omit<PlanStep, 'completed'>[];
  }) => Promise<string>;
  togglePlanStep: (plan: PlanItem, stepId: string) => Promise<void>;
  addCustomPlanStep: (plan: PlanItem, title: string, estimatedDuration: string) => Promise<void>;
  deletePlan: (planId: string) => Promise<void>;
  createCreation: (input: {
    title: string;
    contentType: string;
    tone: string;
    prompt: string;
    content: string;
  }) => Promise<string>;
  updateCreation: (creationId: string, title: string, content: string) => Promise<void>;
  deleteCreation: (creationId: string) => Promise<void>;
  createExecutionAction: (input: {
    requestText: string;
    title: string;
    actionType: ExecutionActionItem['actionType'];
    executionCapability: ExecutionActionItem['executionCapability'];
    proposedSummary: string;
    payloadPreview: string;
    honestyNote: string;
    mailtoRecipient?: string;
    mailtoSubject?: string;
    fileName?: string;
  }) => Promise<string>;
  resolveExecutionAction: (
    actionId: string,
    status: Exclude<ExecutionStatus, 'pending_approval'>,
    executionResult: string
  ) => Promise<void>;
  deleteExecutionAction: (actionId: string) => Promise<void>;
  createCheckin: (input: {
    focusArea: PlanCategory;
    energyLevel: number;
    note: string;
  }) => Promise<string>;
  deleteCheckin: (checkinId: string) => Promise<void>;
  createInsight: (input: {
    summary: string;
    strengths: string[];
    bottlenecks: string[];
    recommendations: InsightRecommendation[];
    userNote: string;
    metricsSnapshot: WorkspaceMetricsSnapshot;
  }) => Promise<string>;
  deleteInsight: (insightId: string) => Promise<void>;
}

const ZynexaContext = createContext<ZynexaContextValue | null>(null);

export const ZynexaProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [emailVerifiedState, setEmailVerifiedState] = useState(false);
  const [profileReady, setProfileReady] = useState(false);
  const [dataLoading, setDataLoading] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);
  const [syncAttempt, setSyncAttempt] = useState(0);

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [plans, setPlans] = useState<PlanItem[]>([]);
  const [creations, setCreations] = useState<CreationItem[]>([]);
  const [actions, setActions] = useState<ExecutionActionItem[]>([]);
  const [insights, setInsights] = useState<ProgressInsightItem[]>([]);
  const [checkins, setCheckins] = useState<ActivityCheckinItem[]>([]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (!firebaseUser) {
        setProfile(null);
        setEmailVerifiedState(false);
        setProfileReady(false);
        setDataError(null);
        setConversations([]);
        setPlans([]);
        setCreations([]);
        setActions([]);
        setInsights([]);
        setCheckins([]);
        setAuthLoading(false);
        return;
      }

      setEmailVerifiedState(Boolean(firebaseUser.emailVerified));

      // Enforce email verification strictly before allowing Firestore access or dashboard entry
      if (!firebaseUser.emailVerified) {
        setProfile(null);
        setProfileReady(false);
        setDataError(null);
        setAuthLoading(false);
        return;
      }

      setDataError(null);

      const userPath = `users/${firebaseUser.uid}`;
      let opType = OperationType.GET;
      try {
        await firebaseUser.getIdToken(syncAttempt > 0);
        const userRef = doc(db, 'users', firebaseUser.uid);
        const snap = await getDoc(userRef);
        const safeDisplayName = (firebaseUser.displayName || 'ZYNEXA User').slice(
          0,
          FIELD_LIMITS.userDisplayName
        );
        const safeEmail = (firebaseUser.email || '').slice(0, 200);
        const safePhoto = (firebaseUser.photoURL || '').slice(0, 1000);

        if (!snap.exists()) {
          opType = OperationType.CREATE;
          await setDoc(userRef, {
            uid: firebaseUser.uid,
            displayName: safeDisplayName,
            email: safeEmail,
            photoURL: safePhoto,
            analyticsApproved: false,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          setProfile({
            uid: firebaseUser.uid,
            displayName: safeDisplayName,
            email: safeEmail,
            photoURL: safePhoto,
            analyticsApproved: false,
          });
        } else {
          const existingData = snap.data() as UserProfile;
          if (
            existingData.displayName !== safeDisplayName ||
            existingData.email !== safeEmail ||
            existingData.photoURL !== safePhoto
          ) {
            opType = OperationType.UPDATE;
            await updateDoc(userRef, {
              displayName: safeDisplayName,
              email: safeEmail,
              photoURL: safePhoto,
              updatedAt: serverTimestamp(),
            });
            setProfile({
              ...existingData,
              displayName: safeDisplayName,
              email: safeEmail,
              photoURL: safePhoto,
            });
          } else {
            setProfile(existingData);
          }
        }
        setProfileReady(true);
      } catch (error) {
        try {
          handleFirestoreError(error, opType, userPath);
        } catch {
          setDataError(
            formatFirestoreUserError(
              error,
              'Unable to sync your private workspace profile. Click Retry Sync to try again.'
            )
          );
        }
      } finally {
        setAuthLoading(false);
      }
    });

    return () => unsub();
  }, [syncAttempt]);

  useEffect(() => {
    if (!user || !emailVerifiedState || !profileReady) return;

    setDataLoading(true);
    setDataError(null);
    const uid = user.uid;
    let settled = 0;
    const markSettled = () => {
      settled += 1;
      if (settled >= 7) {
        setDataLoading(false);
      }
    };
    const handleSnapshotFailure = (err: unknown, op: OperationType, path: string) => {
      setDataLoading(false);
      try {
        handleFirestoreError(err, op, path);
      } catch {
        setDataError(
          formatFirestoreUserError(
            err,
            'Unable to load your private workspace data. Click Retry Sync to try again.'
          )
        );
      }
    };

    const unsubProfile = onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (snap.exists()) {
          setProfile(snap.data() as UserProfile);
        }
        markSettled();
      },
      (err) => handleSnapshotFailure(err, OperationType.GET, `users/${uid}`)
    );

    const unsubConversations = onSnapshot(
      query(collection(db, 'users', uid, 'conversations'), where('userId', '==', uid)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<Conversation, 'id'>) }))
          .sort((a, b) => timestampToMillis(b.updatedAt) - timestampToMillis(a.updatedAt));
        setConversations(list);
        markSettled();
      },
      (err) => handleSnapshotFailure(err, OperationType.LIST, `users/${uid}/conversations`)
    );

    const unsubPlans = onSnapshot(
      query(collection(db, 'users', uid, 'plans'), where('userId', '==', uid)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<PlanItem, 'id'>) }))
          .sort((a, b) => timestampToMillis(b.updatedAt) - timestampToMillis(a.updatedAt));
        setPlans(list);
        markSettled();
      },
      (err) => handleSnapshotFailure(err, OperationType.LIST, `users/${uid}/plans`)
    );

    const unsubCreations = onSnapshot(
      query(collection(db, 'users', uid, 'creations'), where('userId', '==', uid)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<CreationItem, 'id'>) }))
          .sort((a, b) => timestampToMillis(b.updatedAt) - timestampToMillis(a.updatedAt));
        setCreations(list);
        markSettled();
      },
      (err) => handleSnapshotFailure(err, OperationType.LIST, `users/${uid}/creations`)
    );

    const unsubActions = onSnapshot(
      query(collection(db, 'users', uid, 'actions'), where('userId', '==', uid)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<ExecutionActionItem, 'id'>) }))
          .sort((a, b) => timestampToMillis(b.createdAt) - timestampToMillis(a.createdAt));
        setActions(list);
        markSettled();
      },
      (err) => handleSnapshotFailure(err, OperationType.LIST, `users/${uid}/actions`)
    );

    const unsubInsights = onSnapshot(
      query(collection(db, 'users', uid, 'insights'), where('userId', '==', uid)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<ProgressInsightItem, 'id'>) }))
          .sort((a, b) => timestampToMillis(b.createdAt) - timestampToMillis(a.createdAt));
        setInsights(list);
        markSettled();
      },
      (err) => handleSnapshotFailure(err, OperationType.LIST, `users/${uid}/insights`)
    );

    const unsubCheckins = onSnapshot(
      query(collection(db, 'users', uid, 'checkins'), where('userId', '==', uid)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<ActivityCheckinItem, 'id'>) }))
          .sort((a, b) => timestampToMillis(b.createdAt) - timestampToMillis(a.createdAt));
        setCheckins(list);
        markSettled();
      },
      (err) => handleSnapshotFailure(err, OperationType.LIST, `users/${uid}/checkins`)
    );

    return () => {
      unsubProfile();
      unsubConversations();
      unsubPlans();
      unsubCreations();
      unsubActions();
      unsubInsights();
      unsubCheckins();
    };
  }, [user, emailVerifiedState, profileReady, syncAttempt]);

  const metrics: WorkspaceMetricsSnapshot = useMemo(() => {
    const totalPlanSteps = plans.reduce((acc, p) => acc + (p.totalStepsCount || p.steps.length), 0);
    const completedPlanSteps = plans.reduce(
      (acc, p) => acc + (p.completedStepsCount || p.steps.filter((s) => s.completed).length),
      0
    );
    const executedActionsCount = actions.filter(
      (a) => a.status === 'executed' || a.status === 'manual_handoff'
    ).length;
    const pendingActionsCount = actions.filter((a) => a.status === 'pending_approval').length;
    const rejectedActionsCount = actions.filter((a) => a.status === 'rejected').length;

    return {
      conversationsCount: conversations.length,
      plansCount: plans.length,
      totalPlanSteps,
      completedPlanSteps,
      creationsCount: creations.length,
      executedActionsCount,
      pendingActionsCount,
      rejectedActionsCount,
      checkinsCount: checkins.length,
    };
  }, [conversations, plans, creations, actions, checkins]);

  const requireUid = () => {
    if (!user) throw new Error('You must be signed in to save data.');
    if (!user.emailVerified) {
      throw new Error('Please verify your email address before saving data.');
    }
    return user.uid;
  };

  const updateAnalyticsApproval = async (approved: boolean) => {
    const uid = requireUid();
    const path = `users/${uid}`;
    try {
      await updateDoc(doc(db, 'users', uid), {
        analyticsApproved: Boolean(approved),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  };

  const createConversation = async (title: string, preview: string) => {
    const uid = requireUid();
    const convId = createSafeDocId('conv');
    const path = `users/${uid}/conversations/${convId}`;
    try {
      await setDoc(doc(db, 'users', uid, 'conversations', convId), {
        userId: uid,
        title: title.trim().slice(0, FIELD_LIMITS.conversationTitle) || 'New Session',
        lastMessagePreview: preview.trim().slice(0, FIELD_LIMITS.conversationPreview),
        messageCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return convId;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  };

  const addConversationMessage = async (
    conversationId: string,
    role: 'user' | 'assistant',
    content: string,
    nextCount: number,
    updatedTitle?: string
  ) => {
    const uid = requireUid();
    const msgId = createSafeDocId('msg');
    const msgPath = `users/${uid}/conversations/${conversationId}/messages/${msgId}`;
    const trimmed = content.trim().slice(0, FIELD_LIMITS.messageContent);
    try {
      await setDoc(doc(db, 'users', uid, 'conversations', conversationId, 'messages', msgId), {
        userId: uid,
        conversationId,
        role,
        content: trimmed,
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, msgPath);
    }

    const convPath = `users/${uid}/conversations/${conversationId}`;
    try {
      const updatePayload: Record<string, unknown> = {
        lastMessagePreview: trimmed.replace(/\s+/g, ' ').slice(0, FIELD_LIMITS.conversationPreview),
        messageCount: Math.min(5000, Math.max(0, nextCount)),
        updatedAt: serverTimestamp(),
      };
      if (updatedTitle) {
        updatePayload.title = updatedTitle.trim().slice(0, FIELD_LIMITS.conversationTitle);
      }
      await updateDoc(doc(db, 'users', uid, 'conversations', conversationId), updatePayload);
      return msgId;
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, convPath);
    }
  };

  const deleteConversation = async (conversationId: string) => {
    const uid = requireUid();
    const msgsPath = `users/${uid}/conversations/${conversationId}/messages`;
    try {
      const msgsSnap = await getDocs(
        query(
          collection(db, 'users', uid, 'conversations', conversationId, 'messages'),
          where('userId', '==', uid),
          where('conversationId', '==', conversationId)
        )
      );
      await Promise.all(msgsSnap.docs.map((d) => deleteDoc(d.ref)));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, msgsPath);
    }

    const convPath = `users/${uid}/conversations/${conversationId}`;
    try {
      await deleteDoc(doc(db, 'users', uid, 'conversations', conversationId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, convPath);
    }
  };

  const createPlan = async (input: {
    title: string;
    category: PlanCategory;
    summary: string;
    timeframe: string;
    steps: Omit<PlanStep, 'completed'>[];
  }) => {
    const uid = requireUid();
    const planId = createSafeDocId('plan');
    const path = `users/${uid}/plans/${planId}`;
    const boundedSteps: PlanStep[] = input.steps.slice(0, FIELD_LIMITS.planMaxSteps).map((s, idx) => ({
      id: (s.id || `step_${idx + 1}`).slice(0, 64),
      title: s.title.trim().slice(0, 140) || `Step ${idx + 1}`,
      details: (s.details || '').trim().slice(0, 600),
      estimatedDuration: (s.estimatedDuration || '30 min').trim().slice(0, 50),
      completed: false,
    }));

    if (boundedSteps.length === 0) {
      throw new Error('A plan must include at least one actionable step.');
    }

    try {
      await setDoc(doc(db, 'users', uid, 'plans', planId), {
        userId: uid,
        title: input.title.trim().slice(0, FIELD_LIMITS.planTitle),
        category: input.category,
        summary: input.summary.trim().slice(0, FIELD_LIMITS.planSummary),
        timeframe: input.timeframe.trim().slice(0, FIELD_LIMITS.planTimeframe),
        steps: boundedSteps,
        completedStepsCount: 0,
        totalStepsCount: boundedSteps.length,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return planId;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  };

  const togglePlanStep = async (plan: PlanItem, stepId: string) => {
    const uid = requireUid();
    const path = `users/${uid}/plans/${plan.id}`;
    const nextSteps = plan.steps.map((s) =>
      s.id === stepId ? { ...s, completed: !s.completed } : s
    );
    const completedCount = nextSteps.filter((s) => s.completed).length;

    try {
      await updateDoc(doc(db, 'users', uid, 'plans', plan.id), {
        steps: nextSteps,
        completedStepsCount: completedCount,
        totalStepsCount: nextSteps.length,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  };

  const addCustomPlanStep = async (plan: PlanItem, title: string, estimatedDuration: string) => {
    const uid = requireUid();
    if (plan.steps.length >= FIELD_LIMITS.planMaxSteps) {
      throw new Error(`A plan can hold up to ${FIELD_LIMITS.planMaxSteps} steps.`);
    }
    const path = `users/${uid}/plans/${plan.id}`;
    const nextStep: PlanStep = {
      id: createSafeDocId('step'),
      title: title.trim().slice(0, 140),
      details: 'Added manually by you.',
      estimatedDuration: (estimatedDuration.trim() || '30 min').slice(0, 50),
      completed: false,
    };
    const nextSteps = [...plan.steps, nextStep];
    const completedCount = nextSteps.filter((s) => s.completed).length;

    try {
      await updateDoc(doc(db, 'users', uid, 'plans', plan.id), {
        steps: nextSteps,
        completedStepsCount: completedCount,
        totalStepsCount: nextSteps.length,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  };

  const deletePlan = async (planId: string) => {
    const uid = requireUid();
    const path = `users/${uid}/plans/${planId}`;
    try {
      await deleteDoc(doc(db, 'users', uid, 'plans', planId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  };

  const createCreation = async (input: {
    title: string;
    contentType: string;
    tone: string;
    prompt: string;
    content: string;
  }) => {
    const uid = requireUid();
    const id = createSafeDocId('doc');
    const path = `users/${uid}/creations/${id}`;
    try {
      await setDoc(doc(db, 'users', uid, 'creations', id), {
        userId: uid,
        title: input.title.trim().slice(0, FIELD_LIMITS.creationTitle),
        contentType: input.contentType.trim().slice(0, 60),
        tone: input.tone.trim().slice(0, 60),
        prompt: input.prompt.trim().slice(0, FIELD_LIMITS.creationPrompt),
        content: input.content.trim().slice(0, FIELD_LIMITS.creationContent),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return id;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  };

  const updateCreation = async (creationId: string, title: string, content: string) => {
    const uid = requireUid();
    const path = `users/${uid}/creations/${creationId}`;
    try {
      await updateDoc(doc(db, 'users', uid, 'creations', creationId), {
        title: title.trim().slice(0, FIELD_LIMITS.creationTitle),
        content: content.trim().slice(0, FIELD_LIMITS.creationContent),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  };

  const deleteCreation = async (creationId: string) => {
    const uid = requireUid();
    const path = `users/${uid}/creations/${creationId}`;
    try {
      await deleteDoc(doc(db, 'users', uid, 'creations', creationId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  };

  const createExecutionAction = async (input: {
    requestText: string;
    title: string;
    actionType: ExecutionActionItem['actionType'];
    executionCapability: ExecutionActionItem['executionCapability'];
    proposedSummary: string;
    payloadPreview: string;
    honestyNote: string;
    mailtoRecipient?: string;
    mailtoSubject?: string;
    fileName?: string;
  }) => {
    const uid = requireUid();
    const id = createSafeDocId('act');
    const path = `users/${uid}/actions/${id}`;
    try {
      await setDoc(doc(db, 'users', uid, 'actions', id), {
        userId: uid,
        requestText: input.requestText.trim().slice(0, FIELD_LIMITS.actionRequest),
        title: input.title.trim().slice(0, FIELD_LIMITS.actionTitle),
        actionType: input.actionType,
        executionCapability: input.executionCapability,
        proposedSummary: input.proposedSummary.trim().slice(0, 1000),
        payloadPreview: input.payloadPreview.trim().slice(0, FIELD_LIMITS.actionPayload),
        honestyNote: input.honestyNote.trim().slice(0, 800),
        mailtoRecipient: (input.mailtoRecipient || '').trim().slice(0, 200),
        mailtoSubject: (input.mailtoSubject || '').trim().slice(0, 200),
        fileName: (input.fileName || '').trim().slice(0, 140),
        status: 'pending_approval',
        executionResult: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return id;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  };

  const resolveExecutionAction = async (
    actionId: string,
    status: Exclude<ExecutionStatus, 'pending_approval'>,
    executionResult: string
  ) => {
    const uid = requireUid();
    const path = `users/${uid}/actions/${actionId}`;
    try {
      await updateDoc(doc(db, 'users', uid, 'actions', actionId), {
        status,
        executionResult: executionResult.trim().slice(0, FIELD_LIMITS.actionResult),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  };

  const deleteExecutionAction = async (actionId: string) => {
    const uid = requireUid();
    const path = `users/${uid}/actions/${actionId}`;
    try {
      await deleteDoc(doc(db, 'users', uid, 'actions', actionId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  };

  const createCheckin = async (input: {
    focusArea: PlanCategory;
    energyLevel: number;
    note: string;
  }) => {
    const uid = requireUid();
    const id = createSafeDocId('chk');
    const path = `users/${uid}/checkins/${id}`;
    try {
      await setDoc(doc(db, 'users', uid, 'checkins', id), {
        userId: uid,
        focusArea: input.focusArea,
        energyLevel: Math.min(5, Math.max(1, Math.round(input.energyLevel))),
        note: input.note.trim().slice(0, FIELD_LIMITS.checkinNote),
        createdAt: serverTimestamp(),
      });
      return id;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  };

  const deleteCheckin = async (checkinId: string) => {
    const uid = requireUid();
    const path = `users/${uid}/checkins/${checkinId}`;
    try {
      await deleteDoc(doc(db, 'users', uid, 'checkins', checkinId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  };

  const createInsight = async (input: {
    summary: string;
    strengths: string[];
    bottlenecks: string[];
    recommendations: InsightRecommendation[];
    userNote: string;
    metricsSnapshot: WorkspaceMetricsSnapshot;
  }) => {
    const uid = requireUid();
    const id = createSafeDocId('ins');
    const path = `users/${uid}/insights/${id}`;
    try {
      await setDoc(doc(db, 'users', uid, 'insights', id), {
        userId: uid,
        summary: input.summary.trim().slice(0, 1500),
        strengths: input.strengths.slice(0, 10).map((s) => s.slice(0, 300)),
        bottlenecks: input.bottlenecks.slice(0, 10).map((b) => b.slice(0, 300)),
        recommendations: input.recommendations.slice(0, 10),
        userNote: input.userNote.trim().slice(0, FIELD_LIMITS.insightNote),
        metricsSnapshot: input.metricsSnapshot,
        createdAt: serverTimestamp(),
      });
      return id;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  };

  const deleteInsight = async (insightId: string) => {
    const uid = requireUid();
    const path = `users/${uid}/insights/${insightId}`;
    try {
      await deleteDoc(doc(db, 'users', uid, 'insights', insightId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  };

  const retrySync = () => {
    setDataError(null);
    setSyncAttempt((prev) => prev + 1);
  };

  const refreshEmailVerification = async (): Promise<boolean> => {
    const current = auth.currentUser;
    if (!current) return false;
    await current.reload();
    await current.getIdToken(true);
    const verified = Boolean(auth.currentUser?.emailVerified);
    setEmailVerifiedState(verified);
    if (verified) {
      setSyncAttempt((prev) => prev + 1);
    }
    return verified;
  };

  const emailVerificationRequired = Boolean(user && !emailVerifiedState);

  const value: ZynexaContextValue = {
    user,
    profile,
    authLoading,
    emailVerificationRequired,
    refreshEmailVerification,
    dataLoading,
    dataError,
    retrySync,
    conversations,
    plans,
    creations,
    actions,
    insights,
    checkins,
    metrics,
    updateAnalyticsApproval,
    createConversation,
    addConversationMessage,
    deleteConversation,
    createPlan,
    togglePlanStep,
    addCustomPlanStep,
    deletePlan,
    createCreation,
    updateCreation,
    deleteCreation,
    createExecutionAction,
    resolveExecutionAction,
    deleteExecutionAction,
    createCheckin,
    deleteCheckin,
    createInsight,
    deleteInsight,
  };

  return <ZynexaContext.Provider value={value}>{children}</ZynexaContext.Provider>;
};

export function useZynexa() {
  const ctx = useContext(ZynexaContext);
  if (!ctx) {
    throw new Error('useZynexa must be used inside ZynexaProvider.');
  }
  return ctx;
}
