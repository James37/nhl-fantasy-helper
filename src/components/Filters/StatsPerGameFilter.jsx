import { useContext } from "react";
import { Col, Form } from "react-bootstrap";
import { PlayerTableContext } from "../../context/PlayerTableContext.jsx";

const StatsPerGameFilter = () => {
  const { filterOptions, setFilterOptions } = useContext(PlayerTableContext);

  return (
    <Col sm={3} lg="auto" className="mb-3">
      <Form.Group controlId="statsPerGameToggle">
        <Form.Label>Stats Per Game</Form.Label>
        <Form.Switch
          type="switch"
          id="statsPerGameToggle"
          label=""
          checked={filterOptions.statsPerGame}
          onChange={(event) =>
            setFilterOptions((currentOptions) => ({
              ...currentOptions,
              statsPerGame: event.target.checked,
            }))
          }
        />
      </Form.Group>
    </Col>
  );
};

export default StatsPerGameFilter;
