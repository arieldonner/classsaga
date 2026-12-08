import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import Login from "./pages/Login";
import StudentDashboard from "./pages/student/StudentDashboard";
import TeacherDashboard from "./pages/teacher/TeacherDashboard";
import ProtectedRoute from "./components/ProtectedRoute";
import Signup from "./pages/Signup";
import PublicRoute from "./components/PublicRoute";
import Navbar from "./components/Navbar";
import CreateClassroom from "./pages/teacher/CreateClassroom";
import JoinClassroom from "./pages/student/JoinClassroom";
import TeacherClassroomDetails from "./pages/teacher/TeacherClassroomDetails";
import ClassroomSettings from "./pages/teacher/ClassroomSettings";
import ClassroomInsights from "./pages/teacher/ClassroomInsights";
import StudentPet from "./pages/student/StudentPet";
import StudentShop from "./pages/student/StudentShop";
import TeacherStudentOverview from "./pages/teacher/TeacherStudentOverview";
import TeacherStudentDetail from "./pages/teacher/TeacherStudentDetail";
import ChooseStarterPet from "./pages/student/ChooseStarterPet";
import StudentBattle from "./pages/student/StudentBattle";
import Settings from "./pages/Settings";
import Achievements from "./pages/student/Achievements";
import Training from "./pages/student/Training";
import AchievementToasts from "./components/AchievementToasts";

function App() {
  return (
    <BrowserRouter>
      <Navbar />
      {/* Outside Routes so unlocks earned on any page still surface. */}
      <AchievementToasts />
      <Routes>
        <Route path="/login" element={<PublicRoute><Login /></PublicRoute>} />
        <Route path="/signup" element={<PublicRoute><Signup /></PublicRoute>} />
        {/* Both roles: no role prop, so any signed-in user reaches it. */}
        <Route path="/settings" element={<ProtectedRoute><Settings /></ProtectedRoute>}/>
        <Route path="/student" element={<ProtectedRoute role="student"> <StudentDashboard /> </ProtectedRoute>}/>
        <Route path="/teacher" element={<ProtectedRoute role="teacher"> <TeacherDashboard /> </ProtectedRoute>}/>
        <Route path="/teacher/classrooms/new" element={<ProtectedRoute role="teacher"> <CreateClassroom /> </ProtectedRoute>}/>
        <Route path="/student/classrooms/join" element={<ProtectedRoute role="student"><JoinClassroom /></ProtectedRoute>}/>
        <Route path="/teacher/classrooms/:id" element={<ProtectedRoute role="teacher"><TeacherClassroomDetails /></ProtectedRoute>}/>
        <Route path="/teacher/classrooms/:id/insights" element={<ProtectedRoute role="teacher"><ClassroomInsights /></ProtectedRoute>}/>
        <Route path="/teacher/classrooms/:id/settings" element={<ProtectedRoute role="teacher"><ClassroomSettings /></ProtectedRoute>}/>
        <Route path="/teacher/classrooms/:id/students" element={<ProtectedRoute role="teacher"><TeacherStudentOverview /></ProtectedRoute>}/>
        <Route path="/teacher/classrooms/:id/students/:studentId" element={<ProtectedRoute role="teacher"><TeacherStudentDetail /></ProtectedRoute>}/>
        <Route path="/student/choose-starter" element={<ProtectedRoute role="student"><ChooseStarterPet /></ProtectedRoute>}/>
        <Route path="/student/pet" element={<ProtectedRoute role="student"><StudentPet /></ProtectedRoute>}/>
        <Route path="/student/shop" element={<ProtectedRoute role="student"><StudentShop /></ProtectedRoute>}/>
        <Route path="/student/battle" element={<ProtectedRoute role="student"><StudentBattle /></ProtectedRoute>}/>
        <Route path="/student/achievements" element={<ProtectedRoute role="student"><Achievements /></ProtectedRoute>}/>
        <Route path="/student/training" element={<ProtectedRoute role="student"><Training /></ProtectedRoute>}/>
        <Route path="/" element={<Navigate to="/login" replace />} />
        <Route path="*" element={<Navigate to="/login" />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App
