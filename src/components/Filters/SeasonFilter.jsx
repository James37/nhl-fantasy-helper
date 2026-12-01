import { useContext } from "react";
import { Col, Form } from "react-bootstrap";
import { PlayerTableContext } from "../../context/PlayerTableContext";
import defaultSeasonWeights from "../../data/defaultSeasonWeights.json";

const seasons = Object.keys(defaultSeasonWeights).sort().reverse();

const SeasonFilter = () => {
  const { filterOptions, setFilterOptions } = useContext(PlayerTableContext);

  return (
    <Col sm={3} lg="auto" className="mb-3">
      <Form.Group controlId="seasonFilter">
        <Form.Label>Season</Form.Label>
        <Form.Control
          as="select"
          value={filterOptions.selectedSeason}
          onChange={(e) =>
            setFilterOptions({
              ...filterOptions,
              selectedSeason: e.target.value,
            })
          }
          size="sm"
        >
          <option value="">All</option>
          {seasons.map((season) => (
            <option key={season} value={season}>
              {season.slice(0, 4)}-{season.slice(4)}
            </option>
          ))}
        </Form.Control>
      </Form.Group>
    </Col>
  );
};

export default SeasonFilter;
