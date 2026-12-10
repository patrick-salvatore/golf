defmodule GolfStatsServerWeb.CourseController do
  use GolfStatsServerWeb, :controller
  require Logger

  alias GolfStatsServer.Courses
  alias GolfStatsServer.Courses.Course

  action_fallback(GolfStatsServerWeb.FallbackController)

  # ── Index / Search ─────────────────────────────────────────────────────────

  def index(conn, %{"q" => query}) do
    courses = Courses.search_courses(query)
    render(conn, :index, courses: courses)
  end

  def index(conn, %{"filter" => "mine"}) do
    user = conn.assigns.current_user
    courses = Courses.list_user_courses(user)
    render(conn, :index, courses: courses)
  end

  def index(conn, _params) do
    courses = Courses.list_courses()
    render(conn, :index, courses: courses)
  end

  # ── Create ─────────────────────────────────────────────────────────────────

  def create(conn, %{"course" => course_params}) do
    user = conn.assigns.current_user
    course_params = Map.put(course_params, "user_id", user.id)
    Logger.info("[CourseController] Creating course: #{inspect(Map.drop(course_params, ["hole_definitions"]))}")

    with {:ok, %Course{} = course} <- Courses.create_course(course_params) do
      conn
      |> put_status(:created)
      |> put_resp_header("location", ~p"/api/courses/#{course}")
      |> render(:show_with_holes, course: Courses.get_course_with_holes!(course.id))
    end
  end

  # ── Show ───────────────────────────────────────────────────────────────────

  def show(conn, %{"id" => id}) do
    course = Courses.get_course_with_holes!(id)
    render(conn, :show_with_holes, course: course)
  end

  # ── Update scalar fields ───────────────────────────────────────────────────

  def update(conn, %{"id" => id, "course" => course_params}) do
    course = Courses.get_course!(id)

    with {:ok, %Course{} = updated} <- Courses.update_course(course, course_params) do
      render(conn, :show, course: updated)
    end
  end

  # ── Delete ─────────────────────────────────────────────────────────────────

  def delete(conn, %{"id" => id}) do
    course = Courses.get_course!(id)

    with {:ok, %Course{}} <- Courses.delete_course(course) do
      send_resp(conn, :no_content, "")
    end
  end

  # ── GET /api/courses/:id/holes ─────────────────────────────────────────────
  #
  # Returns the holes JSON for a course.
  # - Published courses: returns hole data (no auth required at this endpoint,
  #   but the route still goes through :auth — callers without a token can use
  #   the public_url from the course response instead).
  # - Draft courses: only the owning user may access.

  def get_holes(conn, %{"id" => id}) do
    user = conn.assigns.current_user
    course = Courses.get_course!(id)

    if course.status != "published" && course.user_id != user.id do
      conn
      |> put_status(:forbidden)
      |> json(%{error: "forbidden"})
    else
      case Courses.get_course_holes(course) do
        {:ok, holes} ->
          json(conn, %{data: holes})

        {:error, reason} ->
          Logger.error("[CourseController] get_holes failed: #{inspect(reason)}")
          conn
          |> put_status(:internal_server_error)
          |> json(%{error: "Failed to load holes"})
      end
    end
  end

  # ── PUT /api/courses/:id/holes ─────────────────────────────────────────────
  #
  # Replace the full holes file for a course.  Only the owning user may call this.

  def update_holes(conn, %{"id" => id, "holes" => holes}) do
    user = conn.assigns.current_user
    course = Courses.get_course!(id)

    if course.user_id != user.id do
      conn
      |> put_status(:forbidden)
      |> json(%{error: "forbidden"})
    else
      case Courses.save_course_holes(course, holes) do
        {:ok, _updated} ->
          send_resp(conn, :no_content, "")

        {:error, reason} ->
          Logger.error("[CourseController] update_holes failed: #{inspect(reason)}")
          conn
          |> put_status(:internal_server_error)
          |> json(%{error: "Failed to save holes"})
      end
    end
  end
end
