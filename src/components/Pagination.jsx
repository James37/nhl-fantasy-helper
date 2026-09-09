import { Button, FormControl } from "react-bootstrap";
import { PlayerTableContext } from "../context/PlayerTableContext";
import { useContext } from "react";

const Pagination = ({ sortedData, currentPage }) => {
  const { pageSize, setPageSize, setCurrentPage } =
    useContext(PlayerTableContext);

  const totalPages = sortedData.length
    ? Math.ceil(sortedData.length / pageSize)
    : 0;

  const handlePageSizeChange = (e) => {
    const nextPageSize = Number(e.target.value);
    if (!Number.isInteger(nextPageSize) || nextPageSize < 1) return;

    setPageSize(nextPageSize);
    setCurrentPage(1);
  };

  return (
    <div className="d-flex justify-content-between sticky-bottom table-pagination">
      <div className="d-flex align-items-center" style={{ maxWidth: "25%" }}>
        <label className="me-1">Rows:</label>
        <FormControl
          size="sm"
          type="number"
          min="1"
          value={pageSize}
          onChange={handlePageSizeChange}
        />
      </div>
      <div className="d-flex align-items-center">
        <Button
          onClick={() => setCurrentPage(currentPage - 1)}
          disabled={currentPage <= 1}
          size="sm"
          variant="outline-primary"
        >
          {"<"}
        </Button>

        <div className="mx-2">
          Page {currentPage} / {totalPages} ({sortedData.length} players)
        </div>

        <Button
          onClick={() => setCurrentPage(currentPage + 1)}
          disabled={totalPages === 0 || currentPage >= totalPages}
          size="sm"
          variant="outline-primary"
        >
          {">"}
        </Button>
      </div>
    </div>
  );
};

export default Pagination;
