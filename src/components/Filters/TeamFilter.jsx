import { useContext } from "react";
import { Col, Form } from "react-bootstrap";
import { PlayerTableContext } from "../../context/PlayerTableContext";
import teams from "../../data/teams.json";

const TeamFilter = () => {
  const { filterOptions, setFilterOptions } = useContext(PlayerTableContext);

  return (
    <Col sm={3} lg="auto" className="mb-3">
      <Form.Group controlId="teamFilter">
        <Form.Label className="me-2">Current Team</Form.Label>
        <Form.Control
          as="select"
          value={filterOptions.selectedTeam}
          onChange={(e) =>
            setFilterOptions({
              ...filterOptions,
              selectedTeam: e.target.value,
            })
          }
          size="sm"
        >
          <option value="">All</option>
          {teams.map((team) => (
            <option key={team} value={team}>
              {team}
            </option>
          ))}
        </Form.Control>
      </Form.Group>
    </Col>
  );
};

export default TeamFilter;
