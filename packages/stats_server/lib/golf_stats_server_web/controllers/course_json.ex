defmodule GolfStatsServerWeb.CourseJSON do
  alias GolfStatsServer.Courses
  alias GolfStatsServer.Courses.Course

  @doc "Renders a list of courses (metadata only)."
  def index(%{courses: courses}), do: %{data: for(course <- courses, do: data(course))}

  @doc "Renders a single course (metadata only)."
  def show(%{course: course}), do: %{data: data(course)}

  @doc "Renders a course with its hole definitions loaded from file storage."
  def show_with_holes(%{course: course}), do: %{data: data_with_holes(course)}

  # ── Serialisers ────────────────────────────────────────────────────────────

  defp data(%Course{} = course) do
    %{
      id: course.id,
      name: course.name,
      city: course.city,
      state: course.state,
      status: course.status,
      lat: course.lat,
      lng: course.lng,
      uuid: course.uuid,
      # Include the public URL when the file is publicly accessible.
      # Clients can use this to fetch holes directly without going through the API.
      # `nil` for draft courses (must use GET /api/courses/:id/holes instead).
      hole_definitions_url: Courses.holes_public_url(course)
    }
  end

  defp data_with_holes(%Course{} = course) do
    holes = Map.get(course, :hole_definitions, [])

    Map.merge(data(course), %{
      hole_definitions: Enum.map(holes, &hole_data/1)
    })
  end

  # Holes coming from the JSON file are string-keyed maps.
  defp hole_data(hole) when is_map(hole) do
    %{
      hole_number:  Map.get(hole, "hole_number"),
      par:          Map.get(hole, "par"),
      handicap:     Map.get(hole, "handicap"),
      lat:          Map.get(hole, "lat"),
      lng:          Map.get(hole, "lng"),
      front_lat:    Map.get(hole, "front_lat"),
      front_lng:    Map.get(hole, "front_lng"),
      back_lat:     Map.get(hole, "back_lat"),
      back_lng:     Map.get(hole, "back_lng"),
      trajectory:   Map.get(hole, "trajectory"),
      geo_features: Map.get(hole, "geo_features"),
      hazards:      Map.get(hole, "hazards"),
      features:     Map.get(hole, "features"),
      notes:        Map.get(hole, "notes"),
      elevation:    Map.get(hole, "elevation"),
      tee_boxes:    tee_boxes_data(Map.get(hole, "tee_boxes", []))
    }
  end

  defp tee_boxes_data(boxes) when is_list(boxes) do
    Enum.map(boxes, fn tb ->
      %{
        name:    Map.get(tb, "name"),
        color:   Map.get(tb, "color"),
        yardage: Map.get(tb, "yardage"),
        lat:     Map.get(tb, "lat"),
        lng:     Map.get(tb, "lng"),
      }
    end)
  end

  defp tee_boxes_data(_), do: []
end
