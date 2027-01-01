import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import type {
  Announcement,
  AnnouncementAudience,
  AnnouncementPriority,
  AttendanceRecord,
  AttendanceStatus,
  EnrollmentStatus,
  FeeCategory,
  FeeInvoice,
  FeeStatus,
  GradeCategory,
  GradeRecord,
  SchoolClass,
  SchoolSettings,
  Student,
  StudentGender,
  Teacher,
  TeacherStatus,
  UserProfile,
  UserRole,
} from '../types/school';
import { makeSafeId } from './schemas';

export async function ensureUserProfile(user: {
  uid: string;
  email: string | null;
  displayName: string | null;
}, isBootstrappedAdmin: boolean): Promise<UserProfile> {
  const path = `users/${user.uid}`;
  try {
    const ref = doc(db, 'users', user.uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const existingProfile = snap.data() as UserProfile;
      if (isBootstrappedAdmin) {
        if (existingProfile.role !== 'admin') {
          await updateDoc(ref, {
            displayName: existingProfile.displayName,
            role: 'admin',
            updatedAt: serverTimestamp(),
          });
        }
        const adminRef = doc(db, 'admins', user.uid);
        const adminSnap = await getDoc(adminRef);
        if (!adminSnap.exists()) {
          await setDoc(adminRef, {
            uid: user.uid,
            email: existingProfile.email || user.email || '',
            grantedBy: user.uid,
            createdAt: serverTimestamp(),
          });
        }
        if (existingProfile.role !== 'admin') {
          const refreshed = await getDoc(ref);
          return refreshed.data() as UserProfile;
        }
      }
      return existingProfile;
    }

    const email = user.email || '';
    const displayName = (user.displayName || email.split('@')[0] || 'User').slice(0, 120);
    const role: UserRole = isBootstrappedAdmin ? 'admin' : 'pending';

    await setDoc(ref, {
      uid: user.uid,
      displayName,
      email,
      role,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (isBootstrappedAdmin) {
      const adminRef = doc(db, 'admins', user.uid);
      const adminSnap = await getDoc(adminRef);
      if (!adminSnap.exists()) {
        await setDoc(adminRef, {
          uid: user.uid,
          email,
          grantedBy: user.uid,
          createdAt: serverTimestamp(),
        });
      }
    }

    const created = await getDoc(ref);
    return created.data() as UserProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchAllSchoolData(): Promise<{
  settings: SchoolSettings | null;
  students: Student[];
  teachers: Teacher[];
  classes: SchoolClass[];
  attendance: AttendanceRecord[];
  grades: GradeRecord[];
  fees: FeeInvoice[];
  announcements: Announcement[];
}> {
  const [
    settingsSnap,
    studentsSnap,
    teachersSnap,
    classesSnap,
    attendanceSnap,
    gradesSnap,
    feesSnap,
    announcementsSnap,
  ] = await Promise.all([
    getDoc(doc(db, 'settings', 'primary')).catch((e) =>
      handleFirestoreError(e, OperationType.GET, 'settings/primary'),
    ),
    getDocs(query(collection(db, 'students'), limit(500))).catch((e) =>
      handleFirestoreError(e, OperationType.LIST, 'students'),
    ),
    getDocs(query(collection(db, 'teachers'), limit(100))).catch((e) =>
      handleFirestoreError(e, OperationType.LIST, 'teachers'),
    ),
    getDocs(query(collection(db, 'classes'), limit(100))).catch((e) =>
      handleFirestoreError(e, OperationType.LIST, 'classes'),
    ),
    getDocs(query(collection(db, 'attendance'), limit(500))).catch((e) =>
      handleFirestoreError(e, OperationType.LIST, 'attendance'),
    ),
    getDocs(query(collection(db, 'grades'), limit(500))).catch((e) =>
      handleFirestoreError(e, OperationType.LIST, 'grades'),
    ),
    getDocs(query(collection(db, 'fees'), limit(250))).catch((e) =>
      handleFirestoreError(e, OperationType.LIST, 'fees'),
    ),
    getDocs(query(collection(db, 'announcements'), limit(100))).catch((e) =>
      handleFirestoreError(e, OperationType.LIST, 'announcements'),
    ),
  ]);

  const students = studentsSnap.docs
    .map((d) => ({ id: d.id, ...(d.data() as Omit<Student, 'id'>) }))
    .sort((a, b) => a.lastName.localeCompare(b.lastName));
  const teachers = teachersSnap.docs
    .map((d) => ({ id: d.id, ...(d.data() as Omit<Teacher, 'id'>) }))
    .sort((a, b) => a.lastName.localeCompare(b.lastName));
  const classes = classesSnap.docs
    .map((d) => ({ id: d.id, ...(d.data() as Omit<SchoolClass, 'id'>) }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const attendance = attendanceSnap.docs
    .map((d) => ({ id: d.id, ...(d.data() as Omit<AttendanceRecord, 'id'>) }))
    .sort((a, b) => b.date.localeCompare(a.date));
  const grades = gradesSnap.docs
    .map((d) => ({ id: d.id, ...(d.data() as Omit<GradeRecord, 'id'>) }))
    .sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0));
  const fees = feesSnap.docs
    .map((d) => ({ id: d.id, ...(d.data() as Omit<FeeInvoice, 'id'>) }))
    .sort((a, b) => b.dueDate.localeCompare(a.dueDate));
  const announcements = announcementsSnap.docs
    .map((d) => ({ id: d.id, ...(d.data() as Omit<Announcement, 'id'>) }))
    .sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0));

  return {
    settings: settingsSnap.exists() ? (settingsSnap.data() as SchoolSettings) : null,
    students,
    teachers,
    classes,
    attendance,
    grades,
    fees,
    announcements,
  };
}

export async function fetchStudentDashboardData(): Promise<{
  settings: SchoolSettings | null;
  classes: SchoolClass[];
  announcements: Announcement[];
}> {
  const [settingsSnap, classesSnap, announcementsSnap] = await Promise.all([
    getDoc(doc(db, 'settings', 'primary')).catch((e) =>
      handleFirestoreError(e, OperationType.GET, 'settings/primary'),
    ),
    getDocs(query(collection(db, 'classes'), limit(100))).catch((e) =>
      handleFirestoreError(e, OperationType.LIST, 'classes'),
    ),
    getDocs(
      query(
        collection(db, 'announcements'),
        where('audience', 'in', ['all', 'students']),
        limit(100),
      ),
    ).catch((e) =>
      handleFirestoreError(e, OperationType.LIST, 'announcements'),
    ),
  ]);

  const classes = classesSnap.docs
    .map((d) => ({ id: d.id, ...(d.data() as Omit<SchoolClass, 'id'>) }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const announcements = announcementsSnap.docs
    .map((d) => ({ id: d.id, ...(d.data() as Omit<Announcement, 'id'>) }))
    .sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0));

  return {
    settings: settingsSnap.exists() ? (settingsSnap.data() as SchoolSettings) : null,
    classes,
    announcements,
  };
}

export async function fetchUsersForAdmin(): Promise<UserProfile[]> {
  try {
    const snap = await getDocs(query(collection(db, 'users'), limit(100)));
    return snap.docs.map((d) => d.data() as UserProfile).sort((a, b) => a.email.localeCompare(b.email));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'users');
  }
}

export async function updateUserRole(
  target: UserProfile,
  newRole: UserRole,
  adminUid: string,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', target.uid), {
      displayName: target.displayName,
      role: newRole,
      updatedAt: serverTimestamp(),
    });
    if (newRole === 'admin') {
      const adminRef = doc(db, 'admins', target.uid);
      const adminSnap = await getDoc(adminRef);
      if (!adminSnap.exists()) {
        await setDoc(adminRef, {
          uid: target.uid,
          email: target.email,
          grantedBy: adminUid,
          createdAt: serverTimestamp(),
        });
      }
    } else if (target.role === 'admin' && target.uid !== adminUid) {
      const adminRef = doc(db, 'admins', target.uid);
      const adminSnap = await getDoc(adminRef);
      if (adminSnap.exists()) {
        await deleteDoc(adminRef).catch(() => {});
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${target.uid}`);
  }
}

// --- Settings ---
export async function saveSchoolSettings(
  data: {
    schoolName: string;
    academicYear: string;
    currentTerm: string;
    address: string;
    phone: string;
    email: string;
  },
  uid: string,
  existsAlready: boolean,
): Promise<void> {
  const path = 'settings/primary';
  try {
    const ref = doc(db, 'settings', 'primary');
    const payload = {
      schoolName: data.schoolName,
      academicYear: data.academicYear,
      currentTerm: data.currentTerm,
      address: data.address,
      phone: data.phone,
      email: data.email,
      updatedBy: uid,
      updatedAt: serverTimestamp(),
    };
    if (existsAlready) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, payload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// --- Students ---
export async function createStudent(
  data: {
    studentCode: string;
    firstName: string;
    lastName: string;
    gradeLevel: string;
    classId: string;
    dateOfBirth: string;
    gender: StudentGender;
    guardianName: string;
    guardianPhone: string;
    enrollmentStatus: EnrollmentStatus;
    notes: string;
  },
  uid: string,
): Promise<string> {
  const id = makeSafeId('stu');
  try {
    await setDoc(doc(db, 'students', id), {
      ...data,
      ownerId: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `students/${id}`);
  }
}

export async function updateStudent(
  id: string,
  data: {
    firstName: string;
    lastName: string;
    gradeLevel: string;
    classId: string;
    dateOfBirth: string;
    gender: StudentGender;
    guardianName: string;
    guardianPhone: string;
    enrollmentStatus: EnrollmentStatus;
    notes: string;
  },
): Promise<void> {
  try {
    await updateDoc(doc(db, 'students', id), {
      ...data,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `students/${id}`);
  }
}

export async function deleteStudent(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'students', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `students/${id}`);
  }
}

// --- Teachers ---
export async function createTeacher(
  data: {
    employeeCode: string;
    firstName: string;
    lastName: string;
    email: string;
    department: string;
    subjectSpecialty: string;
    phone: string;
    status: TeacherStatus;
  },
  uid: string,
): Promise<string> {
  const id = makeSafeId('tch');
  try {
    await setDoc(doc(db, 'teachers', id), {
      ...data,
      ownerId: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `teachers/${id}`);
  }
}

export async function updateTeacher(
  id: string,
  data: {
    firstName: string;
    lastName: string;
    email: string;
    department: string;
    subjectSpecialty: string;
    phone: string;
    status: TeacherStatus;
  },
): Promise<void> {
  try {
    await updateDoc(doc(db, 'teachers', id), {
      ...data,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `teachers/${id}`);
  }
}

export async function deleteTeacher(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'teachers', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `teachers/${id}`);
  }
}

// --- Classes ---
export async function createClass(
  data: {
    classCode: string;
    name: string;
    gradeLevel: string;
    subject: string;
    teacherId: string;
    room: string;
    schedule: string;
    capacity: number;
  },
  uid: string,
): Promise<string> {
  const id = makeSafeId('cls');
  try {
    await setDoc(doc(db, 'classes', id), {
      ...data,
      ownerId: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `classes/${id}`);
  }
}

export async function updateClass(
  id: string,
  data: {
    name: string;
    gradeLevel: string;
    subject: string;
    teacherId: string;
    room: string;
    schedule: string;
    capacity: number;
  },
): Promise<void> {
  try {
    await updateDoc(doc(db, 'classes', id), {
      ...data,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `classes/${id}`);
  }
}

export async function deleteClass(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'classes', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `classes/${id}`);
  }
}

// --- Attendance ---
export async function saveAttendanceBatch(
  classId: string,
  date: string,
  entries: Array<{ studentId: string; status: AttendanceStatus; note: string }>,
  existingIds: Set<string>,
  uid: string,
): Promise<void> {
  try {
    // Query Firestore directly for existing records on this class + date so re-uploads
    // use update() (preserving createdAt) instead of set() (which would fail rules).
    const existingSnap = await getDocs(
      query(
        collection(db, 'attendance'),
        where('classId', '==', classId),
        where('date', '==', date),
      ),
    );
    const liveExistingIds = new Set<string>(existingSnap.docs.map((d) => d.id));
    void existingIds;

    // Firestore enforces a max of 20 distinct exists()/get() calls per writeBatch in security rules.
    // Because each attendance create checks exists(students/{studentId}), chunk writes at 10 docs/batch.
    for (let i = 0; i < entries.length; i += 10) {
      const chunk = entries.slice(i, i + 10);
      const batch = writeBatch(db);
      for (const entry of chunk) {
        const recordId = `${classId}_${date}_${entry.studentId}`.slice(0, 128);
        const ref = doc(db, 'attendance', recordId);
        if (liveExistingIds.has(recordId)) {
          batch.update(ref, {
            status: entry.status,
            note: entry.note.slice(0, 240),
            recordedBy: uid,
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.set(ref, {
            studentId: entry.studentId,
            classId,
            date,
            status: entry.status,
            note: entry.note.slice(0, 240),
            recordedBy: uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'attendance');
  }
}

// --- Grades ---
export async function createGrade(
  data: {
    studentId: string;
    classId: string;
    assessmentTitle: string;
    category: GradeCategory;
    score: number;
    maxScore: number;
    term: string;
  },
  uid: string,
): Promise<string> {
  const id = makeSafeId('grd');
  try {
    await setDoc(doc(db, 'grades', id), {
      ...data,
      recordedBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `grades/${id}`);
  }
}

export async function updateGrade(
  id: string,
  data: {
    assessmentTitle: string;
    category: GradeCategory;
    score: number;
    maxScore: number;
    term: string;
  },
  uid: string,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'grades', id), {
      ...data,
      recordedBy: uid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `grades/${id}`);
  }
}

export async function deleteGrade(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'grades', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `grades/${id}`);
  }
}

// --- Fees ---
export async function createFeeInvoice(
  data: {
    studentId: string;
    invoiceCode: string;
    title: string;
    category: FeeCategory;
    amount: number;
    amountPaid: number;
    dueDate: string;
    status: FeeStatus;
  },
  uid: string,
): Promise<string> {
  const id = makeSafeId('fee');
  try {
    await setDoc(doc(db, 'fees', id), {
      ...data,
      ownerId: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `fees/${id}`);
  }
}

export async function recordFeePayment(
  id: string,
  amountPaid: number,
  status: FeeStatus,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'fees', id), {
      amountPaid,
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `fees/${id}`);
  }
}

export async function deleteFeeInvoice(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'fees', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `fees/${id}`);
  }
}

// --- Announcements ---
export async function createAnnouncement(
  data: {
    title: string;
    body: string;
    audience: AnnouncementAudience;
    priority: AnnouncementPriority;
  },
  authorName: string,
  uid: string,
): Promise<string> {
  const id = makeSafeId('ann');
  try {
    await setDoc(doc(db, 'announcements', id), {
      ...data,
      authorName: authorName.slice(0, 120),
      authorId: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `announcements/${id}`);
  }
}

export async function deleteAnnouncement(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'announcements', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `announcements/${id}`);
  }
}

// --- Bulk CSV Imports (Chunked <= 400 writes per Firestore batch) ---
export async function bulkCreateStudents(
  items: Array<{
    studentCode: string;
    firstName: string;
    lastName: string;
    gradeLevel: string;
    classId: string;
    dateOfBirth: string;
    gender: StudentGender;
    guardianName: string;
    guardianPhone: string;
    enrollmentStatus: EnrollmentStatus;
    notes: string;
  }>,
  uid: string,
): Promise<Array<{ id: string; studentCode: string; firstName: string; lastName: string }>> {
  const created: Array<{ id: string; studentCode: string; firstName: string; lastName: string }> = [];
  try {
    for (let i = 0; i < items.length; i += 400) {
      const chunk = items.slice(i, i + 400);
      const batch = writeBatch(db);
      for (const item of chunk) {
        const id = makeSafeId('stu');
        batch.set(doc(db, 'students', id), {
          ...item,
          ownerId: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        created.push({
          id,
          studentCode: item.studentCode,
          firstName: item.firstName,
          lastName: item.lastName,
        });
      }
      await batch.commit();
    }
    return created;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'students');
  }
}

export async function saveGradesBatch(
  entries: Array<{
    studentId: string;
    classId: string;
    assessmentTitle: string;
    category: GradeCategory;
    score: number;
    maxScore: number;
    term: string;
  }>,
  uid: string,
): Promise<void> {
  try {
    // Chunk at 10 docs/batch so rules exists(students/{studentId}) checks stay under Firestore's 20-call limit.
    for (let i = 0; i < entries.length; i += 10) {
      const chunk = entries.slice(i, i + 10);
      const batch = writeBatch(db);
      for (const entry of chunk) {
        const id = makeSafeId('grd');
        batch.set(doc(db, 'grades', id), {
          ...entry,
          recordedBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'grades');
  }
}

// --- Replace/ensure the 6 core subject classes (English, Maths, IT, Physics, Chemistry, Biology) ---
export async function applyCoreSubjectClasses(
  uid: string,
  existingClasses: SchoolClass[],
  targetGradeLevel = 'Grade 10',
): Promise<void> {
  const coreDefs = [
    { id: 'cls_sample_03', classCode: 'ENG-09', name: 'English', subject: 'English', gradeLevel: 'Grade 9', room: 'Room 302', schedule: 'Mon / Wed · 08:30', capacity: 35 },
    { id: 'cls_sample_01', classCode: 'MTH-10', name: 'Maths', subject: 'Maths', gradeLevel: 'Grade 10', room: 'Room 204', schedule: 'Mon / Wed / Fri · 09:30', capacity: 35 },
    { id: 'cls_sample_05', classCode: 'IT-10', name: 'IT', subject: 'IT', gradeLevel: targetGradeLevel, room: 'Computer Lab 1', schedule: 'Tue / Thu · 09:30', capacity: 35 },
    { id: 'cls_sample_02', classCode: 'PHY-11', name: 'Physics', subject: 'Physics', gradeLevel: 'Grade 11', room: 'Lab 108', schedule: 'Tue / Thu · 11:00', capacity: 35 },
    { id: 'cls_sample_04', classCode: 'CHM-12', name: 'Chemistry', subject: 'Chemistry', gradeLevel: 'Grade 12', room: 'Lab 112', schedule: 'Mon / Wed · 13:00', capacity: 35 },
    { id: 'cls_sample_06', classCode: 'BIO-11', name: 'Biology', subject: 'Biology', gradeLevel: 'Grade 11', room: 'Lab 105', schedule: 'Wed / Fri · 13:30', capacity: 35 },
  ];

  const existingById = new Map(existingClasses.map((c) => [c.id, c]));
  const existingBySubject = new Set(existingClasses.map((c) => c.subject.toLowerCase()));

  try {
    const batch = writeBatch(db);
    let wrote = false;
    for (const def of coreDefs) {
      const match = existingById.get(def.id);
      if (match) {
        // Update existing sample class in place so student/attendance/grade references stay intact
        batch.update(doc(db, 'classes', def.id), {
          name: def.name,
          subject: def.subject,
          gradeLevel: match.gradeLevel,
          teacherId: match.teacherId,
          room: def.room,
          schedule: def.schedule,
          capacity: Math.max(match.capacity, def.capacity),
          updatedAt: serverTimestamp(),
        });
        wrote = true;
      } else if (!existingBySubject.has(def.subject.toLowerCase())) {
        batch.set(doc(db, 'classes', def.id), {
          classCode: def.classCode,
          name: def.name,
          gradeLevel: def.gradeLevel,
          subject: def.subject,
          teacherId: '',
          room: def.room,
          schedule: def.schedule,
          capacity: def.capacity,
          ownerId: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        wrote = true;
      }
    }
    if (wrote) await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'classes');
  }
}

// --- Explicit One-Click Sample School Data Loader (Sequential for rules exists() checks) ---
export async function seedSampleSchoolData(uid: string, authorName: string): Promise<void> {
  try {
    // 1. Settings
    await setDoc(doc(db, 'settings', 'primary'), {
      schoolName: 'Alderbrook Academy',
      academicYear: '2026-2027',
      currentTerm: 'Term 2',
      address: '420 Meadowbrook Avenue, Portland, OR 97205',
      phone: '+1 (503) 555-0194',
      email: 'office@alderbrook.edu',
      updatedBy: uid,
      updatedAt: serverTimestamp(),
    });

    // 2. Teachers
    const teacherRows = [
      { id: 'tch_sample_01', employeeCode: 'FAC-101', firstName: 'Hannah', lastName: 'Okafor', email: 'h.okafor@alderbrook.edu', department: 'Maths', subjectSpecialty: 'Maths', phone: '503-555-0112', status: 'active' as TeacherStatus },
      { id: 'tch_sample_02', employeeCode: 'FAC-102', firstName: 'David', lastName: 'Lindqvist', email: 'd.lindqvist@alderbrook.edu', department: 'Sciences', subjectSpecialty: 'Physics', phone: '503-555-0124', status: 'active' as TeacherStatus },
      { id: 'tch_sample_03', employeeCode: 'FAC-103', firstName: 'Mei', lastName: 'Tanaka', email: 'm.tanaka@alderbrook.edu', department: 'Languages', subjectSpecialty: 'English', phone: '503-555-0138', status: 'active' as TeacherStatus },
      { id: 'tch_sample_04', employeeCode: 'FAC-104', firstName: 'Tomas', lastName: 'Reyes', email: 't.reyes@alderbrook.edu', department: 'Sciences', subjectSpecialty: 'Chemistry', phone: '503-555-0146', status: 'active' as TeacherStatus },
      { id: 'tch_sample_05', employeeCode: 'FAC-105', firstName: 'Nadia', lastName: 'Bekele', email: 'n.bekele@alderbrook.edu', department: 'Technology', subjectSpecialty: 'IT', phone: '503-555-0154', status: 'active' as TeacherStatus },
      { id: 'tch_sample_06', employeeCode: 'FAC-106', firstName: 'Samuel', lastName: 'Kassa', email: 's.kassa@alderbrook.edu', department: 'Sciences', subjectSpecialty: 'Biology', phone: '503-555-0162', status: 'active' as TeacherStatus },
    ];
    const teacherBatch = writeBatch(db);
    for (const t of teacherRows) {
      const { id, ...fields } = t;
      teacherBatch.set(doc(db, 'teachers', id), { ...fields, ownerId: uid, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
    }
    await teacherBatch.commit();

    // 3. Classes (English, Maths, IT, Physics, Chemistry, Biology)
    const classRows = [
      { id: 'cls_sample_01', classCode: 'MTH-10', name: 'Maths', gradeLevel: 'Grade 10', subject: 'Maths', teacherId: 'tch_sample_01', room: 'Room 204', schedule: 'Mon / Wed / Fri · 08:30', capacity: 35 },
      { id: 'cls_sample_02', classCode: 'PHY-11', name: 'Physics', gradeLevel: 'Grade 11', subject: 'Physics', teacherId: 'tch_sample_02', room: 'Lab 108', schedule: 'Tue / Thu · 10:00', capacity: 35 },
      { id: 'cls_sample_03', classCode: 'ENG-09', name: 'English', gradeLevel: 'Grade 9', subject: 'English', teacherId: 'tch_sample_03', room: 'Room 302', schedule: 'Mon / Wed · 11:15', capacity: 35 },
      { id: 'cls_sample_04', classCode: 'CHM-12', name: 'Chemistry', gradeLevel: 'Grade 12', subject: 'Chemistry', teacherId: 'tch_sample_04', room: 'Lab 112', schedule: 'Tue / Thu · 13:30', capacity: 35 },
      { id: 'cls_sample_05', classCode: 'IT-10', name: 'IT', gradeLevel: 'Grade 10', subject: 'IT', teacherId: 'tch_sample_05', room: 'Computer Lab 1', schedule: 'Mon / Fri · 10:00', capacity: 35 },
      { id: 'cls_sample_06', classCode: 'BIO-11', name: 'Biology', gradeLevel: 'Grade 11', subject: 'Biology', teacherId: 'tch_sample_06', room: 'Lab 105', schedule: 'Wed / Fri · 13:30', capacity: 35 },
    ];
    const classBatch = writeBatch(db);
    for (const c of classRows) {
      const { id, ...fields } = c;
      classBatch.set(doc(db, 'classes', id), { ...fields, ownerId: uid, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
    }
    await classBatch.commit();

    // 4. Students (references classes created above)
    const studentRows = [
      { id: 'stu_sample_01', studentCode: 'STU-2601', firstName: 'Amara', lastName: 'Mensah', gradeLevel: 'Grade 10', classId: 'cls_sample_01', dateOfBirth: '2010-04-12', gender: 'Female' as StudentGender, guardianName: 'Kofi Mensah', guardianPhone: '503-555-0201', enrollmentStatus: 'active' as EnrollmentStatus, notes: 'Math Olympiad finalist' },
      { id: 'stu_sample_02', studentCode: 'STU-2602', firstName: 'Lucas', lastName: 'Bergman', gradeLevel: 'Grade 10', classId: 'cls_sample_01', dateOfBirth: '2010-09-28', gender: 'Male' as StudentGender, guardianName: 'Sonia Bergman', guardianPhone: '503-555-0202', enrollmentStatus: 'active' as EnrollmentStatus, notes: '' },
      { id: 'stu_sample_03', studentCode: 'STU-2603', firstName: 'Priya', lastName: 'Nair', gradeLevel: 'Grade 11', classId: 'cls_sample_02', dateOfBirth: '2009-02-19', gender: 'Female' as StudentGender, guardianName: 'Rohan Nair', guardianPhone: '503-555-0203', enrollmentStatus: 'active' as EnrollmentStatus, notes: 'Science lab assistant' },
      { id: 'stu_sample_04', studentCode: 'STU-2604', firstName: 'Daniel', lastName: 'Kowalski', gradeLevel: 'Grade 11', classId: 'cls_sample_02', dateOfBirth: '2009-07-05', gender: 'Male' as StudentGender, guardianName: 'Marta Kowalski', guardianPhone: '503-555-0204', enrollmentStatus: 'active' as EnrollmentStatus, notes: '' },
      { id: 'stu_sample_05', studentCode: 'STU-2605', firstName: 'Sofia', lastName: 'Delgado', gradeLevel: 'Grade 9', classId: 'cls_sample_03', dateOfBirth: '2011-11-14', gender: 'Female' as StudentGender, guardianName: 'Elena Delgado', guardianPhone: '503-555-0205', enrollmentStatus: 'active' as EnrollmentStatus, notes: 'Debate club member' },
      { id: 'stu_sample_06', studentCode: 'STU-2606', firstName: 'Noah', lastName: 'Alvarez', gradeLevel: 'Grade 9', classId: 'cls_sample_03', dateOfBirth: '2011-06-30', gender: 'Male' as StudentGender, guardianName: 'Marco Alvarez', guardianPhone: '503-555-0206', enrollmentStatus: 'active' as EnrollmentStatus, notes: '' },
      { id: 'stu_sample_07', studentCode: 'STU-2607', firstName: 'Nadia', lastName: 'Hassan', gradeLevel: 'Grade 12', classId: 'cls_sample_04', dateOfBirth: '2008-03-22', gender: 'Female' as StudentGender, guardianName: 'Tariq Hassan', guardianPhone: '503-555-0207', enrollmentStatus: 'active' as EnrollmentStatus, notes: 'Senior class secretary' },
      { id: 'stu_sample_08', studentCode: 'STU-2608', firstName: 'Owen', lastName: 'Whitaker', gradeLevel: 'Grade 12', classId: 'cls_sample_04', dateOfBirth: '2008-12-08', gender: 'Male' as StudentGender, guardianName: 'Claire Whitaker', guardianPhone: '503-555-0208', enrollmentStatus: 'active' as EnrollmentStatus, notes: '' },
    ];
    const studentBatch = writeBatch(db);
    for (const s of studentRows) {
      const { id, ...fields } = s;
      studentBatch.set(doc(db, 'students', id), { ...fields, ownerId: uid, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
    }
    await studentBatch.commit();

    // 5. Attendance, Grades, Fees, Announcements (references students & classes created above)
    const today = new Date();
    const fmtDate = (offsetDays: number) => {
      const d = new Date(today);
      d.setDate(d.getDate() - offsetDays);
      return d.toISOString().slice(0, 10);
    };

    const auxBatch = writeBatch(db);

    const attEntries: Array<{ studentId: string; classId: string; date: string; status: AttendanceStatus }> = [
      { studentId: 'stu_sample_01', classId: 'cls_sample_01', date: fmtDate(3), status: 'present' },
      { studentId: 'stu_sample_02', classId: 'cls_sample_01', date: fmtDate(3), status: 'late' },
      { studentId: 'stu_sample_03', classId: 'cls_sample_02', date: fmtDate(3), status: 'present' },
      { studentId: 'stu_sample_04', classId: 'cls_sample_02', date: fmtDate(3), status: 'present' },
      { studentId: 'stu_sample_01', classId: 'cls_sample_01', date: fmtDate(2), status: 'present' },
      { studentId: 'stu_sample_02', classId: 'cls_sample_01', date: fmtDate(2), status: 'present' },
      { studentId: 'stu_sample_05', classId: 'cls_sample_03', date: fmtDate(2), status: 'absent' },
      { studentId: 'stu_sample_06', classId: 'cls_sample_03', date: fmtDate(2), status: 'present' },
      { studentId: 'stu_sample_03', classId: 'cls_sample_02', date: fmtDate(1), status: 'present' },
      { studentId: 'stu_sample_04', classId: 'cls_sample_02', date: fmtDate(1), status: 'excused' },
      { studentId: 'stu_sample_07', classId: 'cls_sample_04', date: fmtDate(1), status: 'present' },
      { studentId: 'stu_sample_08', classId: 'cls_sample_04', date: fmtDate(1), status: 'present' },
      { studentId: 'stu_sample_01', classId: 'cls_sample_01', date: fmtDate(0), status: 'present' },
      { studentId: 'stu_sample_02', classId: 'cls_sample_01', date: fmtDate(0), status: 'present' },
      { studentId: 'stu_sample_05', classId: 'cls_sample_03', date: fmtDate(0), status: 'present' },
      { studentId: 'stu_sample_06', classId: 'cls_sample_03', date: fmtDate(0), status: 'late' },
    ];
    for (const a of attEntries) {
      const recId = `${a.classId}_${a.date}_${a.studentId}`;
      auxBatch.set(doc(db, 'attendance', recId), {
        ...a,
        note: '',
        recordedBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const gradeEntries: Array<{ id: string; studentId: string; classId: string; assessmentTitle: string; category: GradeCategory; score: number; maxScore: number; term: string }> = [
      { id: 'grd_sample_01', studentId: 'stu_sample_01', classId: 'cls_sample_01', assessmentTitle: 'Quadratic Equations Midterm', category: 'exam', score: 94, maxScore: 100, term: 'Term 2' },
      { id: 'grd_sample_02', studentId: 'stu_sample_02', classId: 'cls_sample_01', assessmentTitle: 'Quadratic Equations Midterm', category: 'exam', score: 83, maxScore: 100, term: 'Term 2' },
      { id: 'grd_sample_03', studentId: 'stu_sample_03', classId: 'cls_sample_02', assessmentTitle: 'Kinematics Lab Report', category: 'project', score: 48, maxScore: 50, term: 'Term 2' },
      { id: 'grd_sample_04', studentId: 'stu_sample_04', classId: 'cls_sample_02', assessmentTitle: 'Kinematics Lab Report', category: 'project', score: 39, maxScore: 50, term: 'Term 2' },
      { id: 'grd_sample_05', studentId: 'stu_sample_05', classId: 'cls_sample_03', assessmentTitle: 'Comparative Essay', category: 'assignment', score: 88, maxScore: 100, term: 'Term 2' },
      { id: 'grd_sample_06', studentId: 'stu_sample_06', classId: 'cls_sample_03', assessmentTitle: 'Comparative Essay', category: 'assignment', score: 74, maxScore: 100, term: 'Term 2' },
      { id: 'grd_sample_07', studentId: 'stu_sample_07', classId: 'cls_sample_04', assessmentTitle: 'Stoichiometry & Moles Quiz', category: 'quiz', score: 19, maxScore: 20, term: 'Term 2' },
      { id: 'grd_sample_08', studentId: 'stu_sample_08', classId: 'cls_sample_04', assessmentTitle: 'Stoichiometry & Moles Quiz', category: 'quiz', score: 15, maxScore: 20, term: 'Term 2' },
    ];
    for (const g of gradeEntries) {
      const { id, ...fields } = g;
      auxBatch.set(doc(db, 'grades', id), { ...fields, recordedBy: uid, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
    }

    const feeEntries: Array<{ id: string; studentId: string; invoiceCode: string; title: string; category: FeeCategory; amount: number; amountPaid: number; dueDate: string; status: FeeStatus }> = [
      { id: 'fee_sample_01', studentId: 'stu_sample_01', invoiceCode: 'INV-2601', title: 'Term 2 Tuition', category: 'tuition', amount: 1850, amountPaid: 1850, dueDate: fmtDate(-14), status: 'paid' },
      { id: 'fee_sample_02', studentId: 'stu_sample_02', invoiceCode: 'INV-2602', title: 'Term 2 Tuition', category: 'tuition', amount: 1850, amountPaid: 925, dueDate: fmtDate(-10), status: 'partial' },
      { id: 'fee_sample_03', studentId: 'stu_sample_03', invoiceCode: 'INV-2603', title: 'Physics Lab Materials', category: 'lab', amount: 240, amountPaid: 240, dueDate: fmtDate(-5), status: 'paid' },
      { id: 'fee_sample_04', studentId: 'stu_sample_05', invoiceCode: 'INV-2604', title: 'Term 2 Tuition', category: 'tuition', amount: 1850, amountPaid: 0, dueDate: fmtDate(6), status: 'overdue' },
      { id: 'fee_sample_05', studentId: 'stu_sample_06', invoiceCode: 'INV-2605', title: 'Bus Route B Pass', category: 'transport', amount: 320, amountPaid: 0, dueDate: fmtDate(-20), status: 'unpaid' },
      { id: 'fee_sample_06', studentId: 'stu_sample_07', invoiceCode: 'INV-2606', title: 'Term 2 Tuition', category: 'tuition', amount: 1850, amountPaid: 1850, dueDate: fmtDate(-14), status: 'paid' },
    ];
    for (const f of feeEntries) {
      const { id, ...fields } = f;
      auxBatch.set(doc(db, 'fees', id), { ...fields, ownerId: uid, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
    }

    const annEntries: Array<{ id: string; title: string; body: string; audience: AnnouncementAudience; priority: AnnouncementPriority }> = [
      { id: 'ann_sample_01', title: 'Term 2 Parent-Teacher Conferences', body: 'Conferences will be held next Thursday from 15:00 to 19:00 in the main building. Please confirm your room assignments by Tuesday afternoon.', audience: 'parents', priority: 'important' },
      { id: 'ann_sample_02', title: 'Updated Physics Lab Safety Checklist', body: 'All Grade 11 lab sections should review the revised eye protection and equipment sign-out procedure prior to Friday practicals.', audience: 'teachers', priority: 'normal' },
      { id: 'ann_sample_03', title: 'Winter Library Hours', body: 'The study commons will stay open until 18:00 Monday through Thursday for exam preparation.', audience: 'all', priority: 'normal' },
    ];
    for (const ann of annEntries) {
      const { id, ...fields } = ann;
      auxBatch.set(doc(db, 'announcements', id), {
        ...fields,
        authorName: authorName.slice(0, 120),
        authorId: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await auxBatch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'sample-seed');
  }
}
