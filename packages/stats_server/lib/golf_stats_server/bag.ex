defmodule GolfStatsServer.Bag do
  @moduledoc """
  The Bag context.
  """

  import Ecto.Query, warn: false
  alias GolfStatsServer.Repo

  alias GolfStatsServer.Bag.Club
  alias GolfStatsServer.Bag.ClubDefinition

  def list_clubs(user) do
    Repo.all(from(c in Club, where: c.user_id == ^user.id))
  end

  def list_club_definitions do
    Repo.all(from(d in ClubDefinition, order_by: [asc: :sort_order]))
  end

  @doc """
  Gets a single club.

  Raises `Ecto.NoResultsError` if the Club does not exist.

  ## Examples

      iex> get_club!(123)
      %Club{}

      iex> get_club!(456)
      ** (Ecto.NoResultsError)

  """
  def get_club!(id), do: Repo.get!(Club, id)

  @doc """
  Creates a club.

  ## Examples

      iex> create_club(%{field: value})
      {:ok, %Club{}}

      iex> create_club(%{field: bad_value})
      {:error, %Ecto.Changeset{}}

  """
  def create_club(user, attrs \\ %{}) do
    %Club{}
    |> Club.changeset(Map.put(attrs, "user_id", user.id))
    |> Repo.insert()
  end

  @doc """
  Updates a club.

  ## Examples

      iex> update_club(club, %{field: new_value})
      {:ok, %Club{}}

      iex> update_club(club, %{field: bad_value})
      {:error, %Ecto.Changeset{}}

  """
  def update_club(%Club{} = club, attrs) do
    club
    |> Club.changeset(attrs)
    |> Repo.update()
  end

  @doc """
  Deletes a club.

  ## Examples

      iex> delete_club(club)
      {:ok, %Club{}}

      iex> delete_club(club)
      {:error, %Ecto.Changeset{}}

  """
  def delete_club(%Club{} = club) do
    Repo.delete(club)
  end

  @doc """
  Returns an `%Ecto.Changeset{}` for tracking club changes.

  ## Examples

      iex> change_club(club)
      %Ecto.Changeset{data: %Club{}}

  """
  def change_club(%Club{} = club, attrs \\ %{}) do
    Club.changeset(club, attrs)
  end

  def create_bag(_user, club_definition_ids) when club_definition_ids == [] do
    {:ok, []}
  end

  def create_bag(user, club_definition_ids) when is_list(club_definition_ids) do
    Repo.transaction(fn ->
      club_definition_ids
      |> Enum.map(fn club_definition_id ->
        # Get the club definition to populate name and type
        definition = Repo.get!(ClubDefinition, club_definition_id)

        attrs = %{
          "club_definition_id" => club_definition_id,
          "name" => definition.name,
          "type" => definition.type
        }

        case create_club(user, attrs) do
          {:ok, club} -> club
          {:error, changeset} -> Repo.rollback(changeset)
        end
      end)
    end)
  end

  def replace_bag(user, club_definition_ids) when is_list(club_definition_ids) do
    Repo.transaction(fn ->
      # Delete existing clubs
      from(c in Club, where: c.user_id == ^user.id)
      |> Repo.delete_all()

      # Create new clubs
      club_definition_ids
      |> Enum.map(fn club_definition_id ->
        # Get the club definition to populate name and type
        definition = Repo.get!(ClubDefinition, club_definition_id)

        attrs = %{
          "club_definition_id" => club_definition_id,
          "name" => definition.name,
          "type" => definition.type
        }

        case create_club(user, attrs) do
          {:ok, club} -> club
          {:error, changeset} -> Repo.rollback(changeset)
        end
      end)
    end)
  end
end
