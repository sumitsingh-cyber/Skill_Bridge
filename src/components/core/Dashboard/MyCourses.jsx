import { useEffect, useState } from "react"
import { VscAdd } from "react-icons/vsc"
import { useSelector } from "react-redux"
import { useNavigate } from "react-router-dom"

import { fetchInstructorCourses } from "../../../services/operations/courseDetailsAPI"
import IconBtn from "../../common/IconBtn"
import CoursesTable from "./InstructorCourses/CoursesTable"

export default function MyCourses() {
  const { token } = useSelector((state) => state.auth)
  const navigate = useNavigate()
  const [courses, setCourses] = useState([])

  useEffect(() => {
    const fetchCourses = async () => {
      const result = await fetchInstructorCourses(token)
      if (Array.isArray(result)) {
        setCourses(result)
      } else {
        setCourses([])
      }
    }
    fetchCourses()
    const onSync = (e) => {
      if (e.detail?.includes("instructorCourses")) fetchCourses()
    }
    window.addEventListener("skillbridge:sync", onSync)
    return () => window.removeEventListener("skillbridge:sync", onSync)
  }, [token])

  return (
    <div>
      <div className="mb-14 flex items-center justify-between">
        <h1 className="text-3xl font-medium text-gray-100">
          My Courses
        </h1>

        <IconBtn
          text="Add Course"
          onClick={() => navigate("/dashboard/add-course")}
        >
          <VscAdd />
        </IconBtn>
      </div>

      {Array.isArray(courses) && (
        <CoursesTable courses={courses} setCourses={setCourses} />
      )}
    </div>
  )
}
